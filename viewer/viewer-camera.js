    Archify.view = (function () {
      var container = document.querySelector('.diagram-container');
      var svg = container.querySelector('svg');
      var outBtn = container.querySelector('[data-view="out"]');
      var resetBtn = container.querySelector('[data-view="reset"]');
      var resetDetailLabel = resetBtn.querySelector('[data-view-detail]');
      var resetPercentLabel = resetBtn.querySelector('[data-view-percent]');
      var inBtn = container.querySelector('[data-view="in"]');
      var state = { scale: 1, x: 0, y: 0, mode: 'overview' };
      var minimumZoom = 0.25;
      var maximumZoom = 3;
      // Canvas stage (Processy). Scale 1 is the whole drawing fitted in the stage;
      // home is the reading view, which may be larger than the stage.
      var CANVAS_STAGE_SHARE = 0.8;
      var CANVAS_HOME_UNIT_PX = 1.25;
      var CANVAS_MAX_UNIT_PX = 4;
      var canvasOn = false;
      var atHome = false;
      var canvasFrame = 0;
      var wheelTimer = 0;
      var gestureBase = 1;
      var drag = null;
      var cameraTimer = null;
      var cameraFrame = null;
      var cameraGeneration = 0;
      var cameraTransaction = null;
      var clipFrame = 0;
      var resizeFrame = 0;
      var autoScrollUntil = 0;
      var originalFlowHeight = container.style.getPropertyValue('height');
      var originalFlowHeightPriority = container.style.getPropertyPriority('height');
      var originalFlowAlignment = container.style.getPropertyValue('align-items');
      var originalFlowAlignmentPriority = container.style.getPropertyPriority('align-items');
      var compactPageFlow = false;

      var viewBox = svg.viewBox && svg.viewBox.baseVal;

      function canvasStage() {
        return svg.getAttribute('data-diagram-type') === 'bpmn' && window.innerWidth > 720 &&
          ordinaryPage() && !document.documentElement.hasAttribute('data-frame');
      }
      // Marks the page and sizes the stage: 80% of the window height, or what is left under the header.
      function syncCanvasStage() {
        var html = document.documentElement;
        var on = canvasStage();
        if (!on) {
          if (html.hasAttribute('data-canvas-stage')) {
            html.removeAttribute('data-canvas-stage');
            container.style.removeProperty('--processy-stage-height');
          }
          return false;
        }
        if (html.getAttribute('data-canvas-stage') !== 'true') html.setAttribute('data-canvas-stage', 'true');
        var top = container.getBoundingClientRect().top + window.scrollY;
        var floor = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
        var height = Math.max(320, Math.min(Math.round(window.innerHeight * CANVAS_STAGE_SHARE),
          Math.floor(window.innerHeight - top - floor))) + 'px';
        if (container.style.getPropertyValue('--processy-stage-height') !== height) {
          container.style.setProperty('--processy-stage-height', height);
        }
        return true;
      }
      function minZoom() { return canvasOn ? 1 : minimumZoom; }
      function maxZoom() {
        if (!canvasOn) return maximumZoom;
        var metrics = contentMetrics();
        return metrics ? Math.max(maximumZoom, CANVAS_MAX_UNIT_PX / metrics.scale) : maximumZoom;
      }
      // The drawing's box inside the SVG viewport at the current camera scale.
      function canvasContent(scale) {
        var metrics = contentMetrics();
        if (!metrics) return null;
        return {
          boxWidth: metrics.width,
          boxHeight: metrics.height,
          left: metrics.offsetX * scale,
          top: metrics.offsetY * scale,
          width: viewBox.width * metrics.scale * scale,
          height: viewBox.height * metrics.scale * scale
        };
      }
      // Never shows empty margins: a side that fits is centred, a side that does not stops at its edges.
      function clampCanvas() {
        state.scale = Math.max(minZoom(), Math.min(maxZoom(), state.scale));
        var content = canvasContent(state.scale);
        if (!content) return;
        state.x = content.width <= content.boxWidth
          ? (content.boxWidth - content.width) / 2 - content.left
          : Math.min(-content.left, Math.max(content.boxWidth - content.left - content.width, state.x));
        state.y = content.height <= content.boxHeight
          ? (content.boxHeight - content.height) / 2 - content.top
          : Math.min(-content.top, Math.max(content.boxHeight - content.top - content.height, state.y));
      }
      // How far the drawing can still move on each side, in pixels.
      function canvasRoom() {
        var content = canvasContent(state.scale);
        if (!content) return { left: 0, right: 0, up: 0, down: 0 };
        var wide = content.width > content.boxWidth + 0.5;
        var tall = content.height > content.boxHeight + 0.5;
        return {
          left: wide ? -content.left - state.x : 0,
          right: wide ? state.x - (content.boxWidth - content.left - content.width) : 0,
          up: tall ? -content.top - state.y : 0,
          down: tall ? state.y - (content.boxHeight - content.top - content.height) : 0
        };
      }
      // Reading view: fill the stage's free side until labels reach a comfortable size, from the start of the process.
      function canvasHome() {
        var metrics = contentMetrics();
        if (!metrics) return { scale: 1, x: 0, y: 0 };
        var fill = Math.max(metrics.width / (viewBox.width * metrics.scale), metrics.height / (viewBox.height * metrics.scale));
        var scale = Math.max(1, Math.min(fill, CANVAS_HOME_UNIT_PX / metrics.scale, maxZoom()));
        return { scale: scale, x: -metrics.offsetX * scale, y: -metrics.offsetY * scale };
      }
      function goHome() {
        syncCanvasStage();
        var home = canvasHome();
        state = { scale: home.scale, x: home.x, y: home.y, mode: 'overview' };
        atHome = true;
        apply();
      }
      // Follows the page in and out of the canvas stage (window size, presentation, print). True when it drew.
      function refreshCanvas() {
        var was = canvasOn;
        canvasOn = syncCanvasStage();
        if (canvasOn) {
          if (!was || atHome) goHome();
          else apply();
          return true;
        }
        if (was) {
          atHome = false;
          state = { scale: 1, x: 0, y: 0, mode: 'overview' };
          apply();
          return true;
        }
        return false;
      }
      function scheduleCanvas() {
        if (canvasFrame || !canvasOn) return;
        canvasFrame = requestAnimationFrame(function () {
          canvasFrame = 0;
          refreshCanvas();
        });
      }
      // A wheel or a pinch sends many small steps: the drawing follows them at once, with no easing.
      function wheeling() {
        container.classList.add('is-wheeling');
        if (wheelTimer) clearTimeout(wheelTimer);
        wheelTimer = setTimeout(function () {
          wheelTimer = 0;
          container.classList.remove('is-wheeling');
        }, 160);
      }
      // Zooms keeping the point under the pointer in place.
      function zoomAt(next, clientX, clientY) {
        if (state.mode !== 'manual') interruptCamera();
        next = Math.max(minZoom(), Math.min(maxZoom(), next));
        var previous = state.scale;
        if (Math.abs(next - previous) < 0.0005) return;
        var rendered = sampleRenderedState();
        var rect = svg.getBoundingClientRect();
        var pointX = clientX - (rect.left - rendered.x);
        var pointY = clientY - (rect.top - rendered.y);
        var contentX = (pointX - state.x) / previous;
        var contentY = (pointY - state.y) / previous;
        state.scale = next;
        state.x = pointX - contentX * next;
        state.y = pointY - contentY * next;
        apply();
      }
      function panCanvas(dx, dy) {
        if (state.mode !== 'manual') interruptCamera();
        state.x += dx;
        state.y += dy;
        apply();
      }

      function clamp() {
        if (canvasOn) {
          clampCanvas();
          return;
        }
        var width = svg.clientWidth || 1;
        var height = svg.clientHeight || 1;
        if (state.scale < 1) {
          var visibleWidth = Math.min(width, container.clientWidth);
          var availableX = visibleWidth - width * state.scale;
          state.x = availableX >= 0 ? container.scrollLeft + availableX / 2
            : Math.max(container.scrollLeft + availableX, Math.min(container.scrollLeft, state.x));
          // Long sequences keep their first rows in view instead of centering
          // inside a layout box that can be several screens tall.
          state.y = height > window.innerHeight ? 0 : height * (1 - state.scale) / 2;
          return;
        }
        state.x = Math.min(0, Math.max(width - width * state.scale, state.x));
        state.y = Math.min(0, Math.max(height - height * state.scale, state.y));
      }
      function reducedMotion() {
        return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      }
      function contentMetrics() {
        if (!viewBox || viewBox.width <= 0 || viewBox.height <= 0) return null;
        var width = svg.clientWidth || 1;
        var height = svg.clientHeight || 1;
        var scale = Math.min(width / viewBox.width, height / viewBox.height);
        return {
          width: width,
          height: height,
          scale: scale,
          offsetX: (width - viewBox.width * scale) / 2,
          offsetY: (height - viewBox.height * scale) / 2
        };
      }
      function logicalViewport() {
        var metrics = contentMetrics();
        if (!metrics) return null;
        var camera = sampleRenderedState();
        var x;
        var y;
        var width;
        var height;
        if (window.innerWidth <= 720 && container.hasAttribute('data-wide-diagram') && camera.scale >= 1) {
          x = viewBox.x + container.scrollLeft / metrics.scale;
          y = viewBox.y;
          width = Math.min(viewBox.width, Math.max(1, container.clientWidth / metrics.scale));
          height = viewBox.height;
        } else {
          x = viewBox.x + (((container.scrollLeft - camera.x) / camera.scale) - metrics.offsetX) / metrics.scale;
          y = viewBox.y + ((-camera.y / camera.scale) - metrics.offsetY) / metrics.scale;
          width = Math.min(viewBox.width, Math.min(metrics.width, container.clientWidth) / camera.scale / metrics.scale);
          height = Math.min(viewBox.height, metrics.height / camera.scale / metrics.scale);
        }
        width = Math.max(1, Math.min(viewBox.width, width));
        height = Math.max(1, Math.min(viewBox.height, height));
        x = Math.max(viewBox.x, Math.min(viewBox.x + viewBox.width - width, x));
        y = Math.max(viewBox.y, Math.min(viewBox.y + viewBox.height - height, y));
        // The camera's layout box can span several browser screens. Intersect
        // its logical bounds with the actual window, including page scrolling.
        var matrix = svg.getScreenCTM();
        if (matrix && matrix.d > 0) {
          var end = y + height;
          y = Math.max(y, Math.min(end - 1, -matrix.f / matrix.d));
          height = Math.max(1, Math.min(end, (window.innerHeight - matrix.f) / matrix.d) - y);
        }
        return { x: x, y: y, width: width, height: height, scale: camera.scale };
      }
      function detailLevel() {
        if (state.mode === 'semantic') return 'full';
        if (state.scale >= 1.75) return 'full';
        if (state.scale >= 1) return 'read';
        return 'map';
      }
      function renderControls() {
        var semantic = state.mode === 'semantic' && state.scale > 1.01;
        var detail = detailLevel();
        var canvasMetrics = canvasOn ? contentMetrics() : null;
        var percent = Math.round(state.scale * (canvasMetrics ? canvasMetrics.scale : 1) * 100) + '%';
        var levelLabel = viewerText('viewer.nav.level.' + detail);
        var detailHint = detail === 'map'
          ? viewerText('viewer.nav.detail.map')
          : detail === 'read'
            ? viewerText('viewer.nav.detail.read')
            : viewerText('viewer.nav.detail.full');
        var resolvedLevel = semantic ? viewerText('viewer.nav.level.auto') : levelLabel;
        var showDetailLevel = semantic || detail !== 'read';
        if (resetDetailLabel) {
          resetDetailLabel.textContent = resolvedLevel;
          resetDetailLabel.hidden = !showDetailLevel;
        }
        if (resetPercentLabel) resetPercentLabel.textContent = percent;
        resetBtn.toggleAttribute('data-detail-visible', showDetailLevel);
        resetBtn.title = viewerText('viewer.nav.camera.title', {
          semantic: semantic ? viewerText('viewer.nav.camera.semantic') : '',
          hint: detailHint
        });
        var readout = (showDetailLevel ? resolvedLevel + ' ' : '') + percent;
        resetBtn.setAttribute('aria-label', readout + ' · ' + viewerText('viewer.nav.camera', { hint: detailHint }));
        resetBtn.setAttribute('data-detail-level', detail);
        container.setAttribute('data-detail-level', detail);
        container.setAttribute('data-camera-mode', state.mode);
        container.setAttribute('data-camera-indicator', semantic ? 'true' : 'false');
      }
      function clipToViewport(camera) {
        camera = camera || state;
        if (camera.scale <= 1.001) {
          svg.style.removeProperty('clip-path');
          return;
        }
        var width = svg.clientWidth || 1;
        var height = svg.clientHeight || 1;
        var scale = camera.scale;
        var top = Math.max(0, Math.min(height, -camera.y / scale));
        var left = Math.max(0, Math.min(width, -camera.x / scale));
        var right = Math.max(0, Math.min(width, width - (width - camera.x) / scale));
        var bottom = Math.max(0, Math.min(height, height - (height - camera.y) / scale));
        svg.style.clipPath = 'inset(' + [top, right, bottom, left].map(function (value) {
          return Math.round(value * 1000) / 1000 + 'px';
        }).join(' ') + ')';
      }
      function cameraSettled(rendered) {
        return Math.abs(rendered.scale - state.scale) < 0.001 &&
          Math.abs(rendered.x - state.x) < 0.05 &&
          Math.abs(rendered.y - state.y) < 0.05;
      }
      // CSS transforms keep the SVG's intrinsic layout size. Shrink only its
      // outer page-flow box for long ordinary diagrams, never the SVG itself:
      // changing its height would feed the smaller size back into camera math.
      function ordinaryPage() {
        var html = document.documentElement;
        return html.getAttribute('data-embed') !== 'true' &&
          html.getAttribute('data-present') !== 'true' &&
          (!window.matchMedia || !window.matchMedia('print').matches);
      }
      function syncPageFlow(camera) {
        camera = camera || state;
        var height = svg.clientHeight;
        var ordinary = ordinaryPage();
        // Restore ordinary flow as soon as the target reaches 100%. Chrome
        // uses that target to resume baseline rail measurement; retaining a
        // partially shrunk box during the CSS transition would inflate reserve.
        if (ordinary && state.scale < 1 && camera.scale < 1 && height > window.innerHeight) {
          var style = getComputedStyle(container);
          var chrome = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth']
            .reduce(function (total, key) { return total + (parseFloat(style[key]) || 0); }, 0);
          var flowHeight = Math.ceil(height * camera.scale + Math.max(0, camera.y) + chrome) + 'px';
          if (container.style.getPropertyValue('height') !== flowHeight) container.style.setProperty('height', flowHeight);
          // The SVG keeps its unscaled layout box while the container is
          // compacted. Centering that box would push the drawing above the
          // frame, so pin its top until the ordinary flow is restored.
          if (container.style.getPropertyValue('align-items') !== 'flex-start') container.style.setProperty('align-items', 'flex-start');
          compactPageFlow = true;
        } else if (compactPageFlow) {
          if (originalFlowHeight) container.style.setProperty('height', originalFlowHeight, originalFlowHeightPriority);
          else container.style.removeProperty('height');
          if (originalFlowAlignment) container.style.setProperty('align-items', originalFlowAlignment, originalFlowAlignmentPriority);
          else container.style.removeProperty('align-items');
          compactPageFlow = false;
        }
      }
      function syncViewportClip() {
        if (clipFrame) cancelAnimationFrame(clipFrame);
        clipFrame = 0;
        function sample() {
          clipFrame = 0;
          var rendered = sampleRenderedState();
          syncPageFlow(rendered);
          clipToViewport(rendered);
          if (Archify.radar && Archify.radar.isOpen()) Archify.radar.sync();
          if (Archify.readerLayout && typeof Archify.readerLayout.syncLegend === 'function') Archify.readerLayout.syncLegend();
          if (!cameraSettled(rendered)) clipFrame = requestAnimationFrame(sample);
        }
        sample();
      }
      function apply() {
        clamp();
        svg.style.transform = 'translate(' + state.x + 'px,' + state.y + 'px) scale(' + state.scale + ')';
        svg.setAttribute('data-view-scale', String(state.scale));
        syncViewportClip();
        renderControls();
        outBtn.disabled = state.scale <= minZoom() + 0.0005;
        inBtn.disabled = state.scale >= maxZoom() - 0.0005;
        var canvasRoomNow = canvasOn ? canvasRoom() : null;
        container.classList.toggle('is-pannable', canvasRoomNow
          ? canvasRoomNow.left + canvasRoomNow.right + canvasRoomNow.up + canvasRoomNow.down > 0.5
          : state.scale > 1);
        if (Archify.radar && typeof Archify.radar.sync === 'function') Archify.radar.sync();
        if (Archify.viewerChromeLayout && typeof Archify.viewerChromeLayout.schedule === 'function') {
          Archify.viewerChromeLayout.schedule();
        }
      }
      function sampleRenderedState() {
        var transform = '';
        try { transform = getComputedStyle(svg).transform || ''; } catch (_) {}
        var match = transform.match(/^matrix\(([^)]+)\)$/);
        if (!match) return { scale: state.scale, x: state.x, y: state.y, mode: state.mode };
        var values = match[1].split(',').map(Number);
        if (values.length !== 6 || !values.every(Number.isFinite)) {
          return { scale: state.scale, x: state.x, y: state.y, mode: state.mode };
        }
        return { scale: values[0], x: values[4], y: values[5], mode: state.mode };
      }
      function finishCameraTransaction(transaction, outcome) {
        if (!transaction || transaction.settled) return false;
        transaction.settled = true;
        transaction.state = outcome || 'complete';
        if (transaction.frame) cancelAnimationFrame(transaction.frame);
        if (transaction.timer) clearTimeout(transaction.timer);
        transaction.frame = null;
        transaction.timer = null;
        if (cameraTransaction === transaction) cameraTransaction = null;
        cameraFrame = null;
        cameraTimer = null;
        container.classList.remove('is-camera-moving');
        container.classList.remove('is-camera-transaction');
        container.removeAttribute('data-camera-transaction');
        if (Archify.focus && Archify.focus.reposition) Archify.focus.reposition();
        transaction.resolve({ id: transaction.id, state: transaction.state });
        return true;
      }
      function cameraReceipt(target, options) {
        var resolver;
        var transaction = {
          id: ++cameraGeneration,
          state: 'running',
          target: target,
          settled: false,
          frame: null,
          timer: null,
          finished: new Promise(function (resolve) { resolver = resolve; }),
          resolve: resolver,
          cancel: function (reason, commitTarget) {
            if (transaction.settled) return false;
            if (commitTarget && transaction.target) {
              if (Object.prototype.hasOwnProperty.call(transaction.target, 'scrollLeft')) {
                container.scrollLeft = transaction.target.scrollLeft;
              } else {
                state = {
                  scale: transaction.target.scale,
                  x: transaction.target.x,
                  y: transaction.target.y,
                  mode: transaction.target.mode
                };
                apply();
              }
            }
            return finishCameraTransaction(transaction, reason || 'cancelled');
          }
        };
        return transaction;
      }
      function stopCameraMotion(reason, commitTarget) {
        if (cameraTransaction && !cameraTransaction.settled) {
          cameraTransaction.cancel(reason || 'cancelled', commitTarget === true);
          return;
        }
        if (cameraTimer) clearTimeout(cameraTimer);
        if (cameraFrame) cancelAnimationFrame(cameraFrame);
        cameraTimer = null;
        cameraFrame = null;
        container.classList.remove('is-camera-moving');
        container.classList.remove('is-camera-transaction');
        container.removeAttribute('data-camera-transaction');
      }
      function interruptCamera(reason) {
        atHome = false;
        var rendered = sampleRenderedState();
        stopCameraMotion(reason || 'manual', false);
        state = rendered;
        state.mode = 'manual';
        apply();
        renderControls();
        if (Archify.routeProbe && Archify.routeProbe.isJourneyPlaying && Archify.routeProbe.isJourneyPlaying()) {
          Archify.routeProbe.pauseJourney({ preserveElapsed: true, reason: reason || 'manual' });
        }
      }
      function zoom(next, options) {
        options = options || {};
        if (options.manual !== false) interruptCamera();
        var previous = state.scale;
        next = Math.max(minZoom(), Math.min(maxZoom(), canvasOn ? next : Math.round(next * 4) / 4));
        if (next === previous) return;
        var longDiagram = svg.clientHeight > window.innerHeight && Math.min(previous, next) < 1;
        var before = longDiagram ? svg.getBoundingClientRect() : null;
        var anchorY = before ? Math.max(0, Math.min(window.innerHeight, before.bottom) + Math.max(0, before.top)) / 2 : 0;
        if (before && (before.bottom <= 0 || before.top >= window.innerHeight)) anchorY = window.innerHeight / 2;
        var logicalY = before ? Math.max(0, Math.min(svg.clientHeight, (anchorY - before.top) / previous)) : 0;
        var documentTop = before ? window.scrollY + before.top - state.y : 0;
        var centerX = (svg.clientWidth || 1) / 2;
        var centerY = (svg.clientHeight || 1) / 2;
        var contentX = (centerX - state.x) / previous;
        var contentY = (centerY - state.y) / previous;
        state.scale = next;
        state.x = centerX - contentX * next;
        state.y = centerY - contentY * next;
        apply();
        if (longDiagram) {
          var scaledHeight = svg.clientHeight * next;
          var pageY = scaledHeight <= window.innerHeight ? documentTop + state.y
            : documentTop + state.y + logicalY * next - anchorY;
          window.scrollTo({ left: window.scrollX, top: Math.max(0, pageY), behavior: 'instant' });
        }
      }
      function reset(options) {
        options = options || {};
        if (canvasOn) {
          // Closing a step keeps the reader where they are. The button goes to the reading view, and from there to the whole process.
          if (options.automatic === true) {
            var kept = sampleRenderedState();
            stopCameraMotion('reset', false);
            state = { scale: kept.scale, x: kept.x, y: kept.y, mode: 'overview' };
            apply();
            return;
          }
          var wasHome = atHome;
          interruptCamera();
          if (wasHome && state.scale > 1.001) {
            state = { scale: 1, x: 0, y: 0, mode: 'manual' };
            apply();
          } else {
            goHome();
          }
          return;
        }
        if (options.automatic !== true) interruptCamera();
        else stopCameraMotion('reset', false);
        state = { scale: 1, x: 0, y: 0, mode: 'overview' };
        apply();
      }
      function scrollLongDiagramTo(contentY, metrics, options) {
        if (!ordinaryPage() || metrics.height <= window.innerHeight) return;
        // apply() may still be animating its CSS transform. Recover the layout
        // origin from the painted transform, then use the final camera target.
        var painted = sampleRenderedState();
        var rect = svg.getBoundingClientRect();
        var pixelScale = rect.height / metrics.height / painted.scale;
        var documentTop = window.scrollY + rect.top - painted.y * pixelScale;
        var target = documentTop + (state.y + contentY * state.scale) * pixelScale - window.innerHeight / 2;
        window.scrollTo({ left: window.scrollX, top: Math.max(0, target), behavior: options.instant ? 'instant' : 'smooth' });
      }
      function centerAt(logicalX, logicalY, options) {
        options = options || {};
        logicalX = Number(logicalX);
        logicalY = Number(logicalY);
        var metrics = contentMetrics();
        if (!metrics || !Number.isFinite(logicalX) || !Number.isFinite(logicalY)) return false;
        interruptCamera();
        if (window.innerWidth <= 720 && container.hasAttribute('data-wide-diagram')) {
          state.scale = 1;
          state.x = 0;
          state.y = 0;
          state.mode = 'manual';
          apply();
          var mobileTarget = (logicalX - viewBox.x) * metrics.scale - container.clientWidth / 2;
          mobileTarget = Math.max(0, Math.min(svg.clientWidth - container.clientWidth, mobileTarget));
          autoScrollUntil = Date.now() + 80;
          try { container.scrollTo({ left: mobileTarget, behavior: options.instant ? 'auto' : 'smooth' }); }
          catch (_) { container.scrollLeft = mobileTarget; }
          scrollLongDiagramTo(metrics.offsetY + (logicalY - viewBox.y) * metrics.scale, metrics, options);
          return true;
        }
        var minimumScale = Math.max(1, Math.min(3, Number(options.minimumScale) || 1));
        var requestedScale = Number(options.scale);
        state.scale = Math.max(minimumScale, Math.min(maxZoom(), Number.isFinite(requestedScale) ? requestedScale : state.scale));
        var contentX = metrics.offsetX + (logicalX - viewBox.x) * metrics.scale;
        var contentY = metrics.offsetY + (logicalY - viewBox.y) * metrics.scale;
        state.x = metrics.width / 2 - contentX * state.scale;
        state.y = metrics.height / 2 - contentY * state.scale;
        state.mode = 'manual';
        apply();
        scrollLongDiagramTo(contentY, metrics, options);
        if (Archify.focus && Archify.focus.reposition) Archify.focus.reposition();
        return true;
      }
      function semanticIds(ids, includeNeighbors) {
        var seeds = Object.create(null);
        var wanted = Object.create(null);
        (ids || []).forEach(function (id) { seeds[id] = true; wanted[id] = true; });
        if (includeNeighbors) {
          Array.prototype.forEach.call(svg.querySelectorAll('[data-edge-from][data-edge-to]'), function (edge) {
            var from = edge.getAttribute('data-edge-from');
            var to = edge.getAttribute('data-edge-to');
            if (seeds[from] || seeds[to]) { wanted[from] = true; wanted[to] = true; }
          });
        }
        return wanted;
      }
      function boxesFor(ids, includeNeighbors) {
        var wanted = semanticIds(ids, includeNeighbors);
        return Array.prototype.slice.call(svg.querySelectorAll('[data-node-id]'))
          .filter(function (node) { return wanted[node.getAttribute('data-node-id')]; })
          .map(function (node) {
            try { return node.getBBox(); } catch (_) { return null; }
          })
          .filter(Boolean);
      }
      function frameDesktop(ids, options) {
        options = options || {};
        // On the canvas stage a chosen step is brought into view on its own; its neighbours can be a screen away.
        var boxes = boxesFor(ids, !canvasOn && options.includeNeighbors === true);
        if (!boxes.length || !viewBox || viewBox.width <= 0 || viewBox.height <= 0) return false;
        var svgWidth = svg.clientWidth || 1;
        var svgHeight = svg.clientHeight || 1;
        var contentScale = Math.min(svgWidth / viewBox.width, svgHeight / viewBox.height);
        var contentOffsetX = (svgWidth - viewBox.width * contentScale) / 2;
        var contentOffsetY = (svgHeight - viewBox.height * contentScale) / 2;
        var minX = Math.min.apply(Math, boxes.map(function (box) { return box.x; }));
        var minY = Math.min.apply(Math, boxes.map(function (box) { return box.y; }));
        var maxX = Math.max.apply(Math, boxes.map(function (box) { return box.x + box.width; }));
        var maxY = Math.max.apply(Math, boxes.map(function (box) { return box.y + box.height; }));
        var bounds = {
          x: contentOffsetX + (minX - viewBox.x) * contentScale,
          y: contentOffsetY + (minY - viewBox.y) * contentScale,
          width: Math.max(1, (maxX - minX) * contentScale),
          height: Math.max(1, (maxY - minY) * contentScale)
        };
        var padding = options.padding || 48;
        var left = padding;
        var right = svgWidth - padding;
        var top = padding;
        var bottom = svgHeight - Math.max(padding, 72);
        var containerRect = container.getBoundingClientRect();
        var visibleTop = Math.max(0, -containerRect.top);
        var visibleBottom = Math.min(svgHeight, window.innerHeight - containerRect.top);
        if (visibleBottom - visibleTop >= 240) {
          top = Math.max(top, visibleTop + padding);
          bottom = Math.min(bottom, visibleBottom - Math.max(padding, 72));
        }
        var chip = document.getElementById('focus-chip');
        if (chip && !chip.hidden) {
          var lensEnd = chip.offsetLeft + chip.offsetWidth + 24 - (svg.offsetLeft || 0);
          left = Math.max(left, Math.min(svgWidth * 0.42, lensEnd));
        }
        var routeReceipt = document.getElementById('route-probe');
        if (routeReceipt && !routeReceipt.hidden && routeReceipt.hasAttribute('data-route-journey')) {
          var receiptTop = routeReceipt.offsetTop;
          var receiptBottom = receiptTop + routeReceipt.offsetHeight;
          if (receiptTop < svgHeight / 2) top = Math.max(top, receiptBottom + 24);
          else bottom = Math.min(bottom, receiptTop - 24);
        }
        if (right <= left || bottom <= top) return false;
        var maxScale = options.maxScale || (options.includeNeighbors ? 1.9 : 2.15);
        var targetScale = Math.min((right - left) / bounds.width, (bottom - top) / bounds.height) * 0.9;
        targetScale = Math.max(1, Math.min(maxScale, targetScale));
        if (targetScale < 1.08) targetScale = 1;
        var target = {
          scale: Math.round(targetScale * 100) / 100,
          x: 0,
          y: 0,
          mode: 'semantic'
        };
        target.x = (left + right) / 2 - (bounds.x + bounds.width / 2) * target.scale;
        target.y = (top + bottom) / 2 - (bounds.y + bounds.height / 2) * target.scale;
        if (canvasOn) {
          // Keep the reader's zoom: zoom out only when the selection does not fit, and move only as far as needed.
          var held = sampleRenderedState();
          var fitScale = Math.max(1, Math.min((right - left) / bounds.width, (bottom - top) / bounds.height) * 0.9);
          var heldX = held.x;
          var heldY = held.y;
          target.scale = Math.min(held.scale, fitScale);
          if (target.scale !== held.scale) {
            heldX = svgWidth / 2 - (svgWidth / 2 - held.x) / held.scale * target.scale;
            heldY = svgHeight / 2 - (svgHeight / 2 - held.y) / held.scale * target.scale;
          }
          var shownX = bounds.x * target.scale + heldX;
          var shownY = bounds.y * target.scale + heldY;
          var shownWidth = bounds.width * target.scale;
          var shownHeight = bounds.height * target.scale;
          target.x = shownWidth > right - left
            ? (left + right) / 2 - (bounds.x + bounds.width / 2) * target.scale
            : heldX + (shownX < left ? left - shownX : shownX + shownWidth > right ? right - shownX - shownWidth : 0);
          target.y = shownHeight > bottom - top
            ? (top + bottom) / 2 - (bounds.y + bounds.height / 2) * target.scale
            : heldY + (shownY < top ? top - shownY : shownY + shownHeight > bottom ? bottom - shownY - shownHeight : 0);
          atHome = false;
        }
        var start = sampleRenderedState();
        stopCameraMotion('replaced', false);
        var transaction = cameraReceipt(target, options);
        cameraTransaction = transaction;
        var instant = options.instant === true || reducedMotion() || document.hidden;
        if (instant) {
          state = target;
          apply();
          finishCameraTransaction(transaction, reducedMotion() ? 'reduced-motion' : (document.hidden ? 'hidden' : 'complete'));
          return transaction;
        }
        var duration = Math.max(180, Math.min(520, Number(options.duration) || 420));
        var startedAt = 0;
        state = start;
        state.mode = 'semantic';
        apply();
        container.classList.add('is-camera-moving');
        container.classList.add('is-camera-transaction');
        container.setAttribute('data-camera-transaction', String(transaction.id));
        var step = function (timestamp) {
          if (cameraTransaction !== transaction || transaction.settled) return;
          if (!startedAt) startedAt = timestamp;
          var fraction = Math.max(0, Math.min(1, (timestamp - startedAt) / duration));
          var eased = 1 - Math.pow(1 - fraction, 3);
          state = {
            scale: start.scale + (target.scale - start.scale) * eased,
            x: start.x + (target.x - start.x) * eased,
            y: start.y + (target.y - start.y) * eased,
            mode: 'semantic'
          };
          apply();
          if (fraction < 1) {
            transaction.frame = requestAnimationFrame(step);
            cameraFrame = transaction.frame;
          } else {
            state = target;
            apply();
            finishCameraTransaction(transaction, 'complete');
          }
        };
        transaction.frame = requestAnimationFrame(step);
        cameraFrame = transaction.frame;
        return transaction;
      }
      function reveal(ids, options) {
        options = options || {};
        if (window.innerWidth > 720) return frameDesktop(ids, options);
        stopCameraMotion('replaced', false);
        state.scale = 1;
        state.x = 0;
        state.y = 0;
        state.mode = 'semantic';
        apply();
        if (!container.hasAttribute('data-wide-diagram')) {
          var contained = cameraReceipt({ scale: 1, x: 0, y: 0, mode: 'semantic' }, options);
          cameraTransaction = contained;
          finishCameraTransaction(contained, 'complete');
          return contained;
        }
        var boxes = boxesFor(ids, options.includeNeighbors === true);
        if (!boxes.length || !viewBox || viewBox.width <= 0) return false;
        var minX = Math.min.apply(Math, boxes.map(function (box) { return box.x; }));
        var maxX = Math.max.apply(Math, boxes.map(function (box) { return box.x + box.width; }));
        var center = (((minX + maxX) / 2 - viewBox.x) / viewBox.width) * (svg.clientWidth || 1);
        var target = Math.max(0, Math.min(svg.clientWidth - container.clientWidth, center - container.clientWidth / 2));
        var transaction = cameraReceipt({ scrollLeft: target }, options);
        cameraTransaction = transaction;
        var instant = options.instant === true || reducedMotion() || document.hidden;
        autoScrollUntil = Date.now() + (instant ? 50 : 470);
        try { container.scrollTo({ left: target, behavior: instant ? 'auto' : 'smooth' }); }
        catch (_) { container.scrollLeft = target; }
        if (instant) finishCameraTransaction(transaction, reducedMotion() ? 'reduced-motion' : (document.hidden ? 'hidden' : 'complete'));
        else {
          transaction.timer = setTimeout(function () { finishCameraTransaction(transaction, 'complete'); }, 460);
          cameraTimer = transaction.timer;
          container.classList.add('is-camera-moving');
          container.setAttribute('data-camera-transaction', String(transaction.id));
        }
        return transaction;
      }
      function syncSemantic() {
        var active = Archify.focus && typeof Archify.focus.active === 'function' ? Archify.focus.active() : null;
        if (typeof active === 'string') return reveal([active], { includeNeighbors: true, reason: 'focus-sync' });
        if (Array.isArray(active) && active.length) return reveal(active, { reason: 'selection-sync' });
        return false;
      }
      function pinControls() {
        container.style.setProperty('--archify-scroll-x', container.scrollLeft + 'px');
      }
      function onScroll() {
        pinControls();
        if (Archify.radar && typeof Archify.radar.sync === 'function') Archify.radar.sync();
        if (window.innerWidth <= 720 && container.hasAttribute('data-wide-diagram') && Date.now() > autoScrollUntil) {
          interruptCamera();
        }
      }
      function onPointerEnd(event) {
        if (!drag) return;
        var moved = drag.moved;
        drag = null;
        container.classList.remove('is-panning');
        try { container.releasePointerCapture(event.pointerId); } catch (_) {}
        if (moved) {
          container.setAttribute('data-just-panned', 'true');
          setTimeout(function () { container.removeAttribute('data-just-panned'); }, 80);
        }
      }

      function stepZoom(direction) {
        zoom(canvasOn ? state.scale * (direction > 0 ? 1.25 : 0.8) : state.scale + direction * 0.25);
      }
      inBtn.addEventListener('click', function () { stepZoom(1); });
      outBtn.addEventListener('click', function () { stepZoom(-1); });
      resetBtn.addEventListener('click', reset);
      container.addEventListener('pointerdown', function (event) {
        if (canvasOn) {
          // The hand moves the drawing from anywhere on it. A press on a step stays a click until it travels.
          if (event.button !== 0 || event.pointerType === 'touch' || !container.classList.contains('is-pannable') ||
              event.target.closest('.diagram-nav, .focus-chip, .node-finder, .diagram-guide, .overview-map, .route-probe, .semantic-lens, button, a[data-archify-drilldown]')) return;
          drag = { startX: event.clientX, startY: event.clientY, x: state.x, y: state.y, moved: false, pending: true };
          return;
        }
        if (state.scale <= 1 || event.button !== 0 || event.target.closest('.diagram-nav, .focus-chip, .node-finder, .diagram-guide, .overview-map, .route-probe, .semantic-lens') || event.target.closest('[data-node-id]') || event.target.closest('[data-relationship-hit-key]')) return;
        interruptCamera();
        drag = { startX: event.clientX, startY: event.clientY, x: state.x, y: state.y, moved: false };
        container.classList.add('is-panning');
        try { container.setPointerCapture(event.pointerId); } catch (_) {}
      });
      container.addEventListener('pointermove', function (event) {
        if (!drag) return;
        if (drag.pending) {
          if ((event.buttons & 1) === 0) { drag = null; return; }
          if (Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY) <= 4) return;
          interruptCamera();
          drag = { startX: event.clientX, startY: event.clientY, x: state.x, y: state.y, moved: true };
          container.classList.add('is-panning');
          try { container.setPointerCapture(event.pointerId); } catch (_) {}
          return;
        }
        var dx = event.clientX - drag.startX;
        var dy = event.clientY - drag.startY;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        state.x = drag.x + dx;
        state.y = drag.y + dy;
        apply();
      });
      container.addEventListener('pointerup', onPointerEnd);
      container.addEventListener('pointercancel', onPointerEnd);
      container.addEventListener('scroll', onScroll, { passive: true });
      // Canvas stage: a pinch (the browser reports it as Ctrl + wheel) or Ctrl/Cmd + wheel zooms at the pointer.
      // Two fingers move the drawing; a vertical wheel is left to the page when the drawing has no room that way.
      container.addEventListener('wheel', function (event) {
        if (!canvasOn || event.target.closest('.focus-chip, .node-finder, .diagram-guide, .overview-map, .route-probe, .semantic-lens')) return;
        var unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault();
          wheeling();
          zoomAt(state.scale * Math.exp(-event.deltaY * unit * 0.01), event.clientX, event.clientY);
          return;
        }
        var sideways = event.shiftKey && !event.deltaX;
        var dx = (sideways ? event.deltaY : event.deltaX) * unit;
        var dy = (sideways ? 0 : event.deltaY) * unit;
        if (!dx && !dy) return;
        var room = canvasRoom();
        if (Math.abs(dx) > Math.abs(dy)) {
          // Also at the edges, so a sideways swipe never turns into the browser's Back.
          event.preventDefault();
          if (room.left + room.right > 0.5) { wheeling(); panCanvas(-dx, room.up + room.down > 0.5 ? -dy : 0); }
          return;
        }
        if ((dy > 0 && room.down > 0.5) || (dy < 0 && room.up > 0.5)) {
          event.preventDefault();
          wheeling();
          panCanvas(room.left + room.right > 0.5 ? -dx : 0, -dy);
        }
      }, { passive: false });
      // Safari reports a trackpad pinch as gesture events.
      container.addEventListener('gesturestart', function (event) {
        if (!canvasOn) return;
        event.preventDefault();
        if (state.mode !== 'manual') interruptCamera();
        gestureBase = state.scale;
      });
      container.addEventListener('gesturechange', function (event) {
        if (!canvasOn) return;
        event.preventDefault();
        wheeling();
        zoomAt(gestureBase * event.scale, event.clientX, event.clientY);
      });
      container.addEventListener('gestureend', function (event) { if (canvasOn) event.preventDefault(); });
      window.addEventListener('resize', function () {
        if (resizeFrame) cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(function () {
          resizeFrame = 0;
          var drawn = refreshCanvas();
          if (state.mode === 'semantic') syncSemantic();
          else if (!drawn) apply();
        });
      });
      // Reader width and Chrome reserve can change without a window resize.
      // Observe their resulting sizes; the SVG remains intrinsically sized, so
      // the outer flow height cannot feed back into its camera base.
      if (typeof ResizeObserver === 'function') {
        var flowObserver = new ResizeObserver(function () { syncPageFlow(sampleRenderedState()); scheduleCanvas(); });
        flowObserver.observe(svg);
        flowObserver.observe(container);
      }
      if (typeof MutationObserver === 'function') {
        new MutationObserver(function () { syncPageFlow(sampleRenderedState()); refreshCanvas(); })
          .observe(document.documentElement, { attributes: true, attributeFilter: ['data-embed', 'data-present'] });
      }
      var printMedia = window.matchMedia && window.matchMedia('print');
      if (printMedia && printMedia.addEventListener) printMedia.addEventListener('change', function () { syncPageFlow(sampleRenderedState()); refreshCanvas(); });
      window.addEventListener('hashchange', function () { requestAnimationFrame(syncSemantic); });
      canvasOn = syncCanvasStage();
      apply();
      pinControls();
      requestAnimationFrame(syncSemantic);
      if (canvasOn) {
        // The whole drawing is laid out first, so the zoom bar finds its place under it; then the reading view opens.
        var openedHome = false;
        var openHome = function () {
          if (openedHome) return;
          openedHome = true;
          if (!canvasOn || state.mode !== 'overview' || Math.abs(state.scale - 1) > 0.001) return;
          wheeling();
          goHome();
        };
        var settled = Archify.layoutStability && typeof Archify.layoutStability.whenStable === 'function'
          ? Archify.layoutStability.whenStable() : Promise.resolve();
        settled.catch(function () {}).then(openHome);
        setTimeout(openHome, 2000);
      }

      return {
        zoomIn: function () { stepZoom(1); },
        zoomOut: function () { stepZoom(-1); },
        // Moves a zoomed-in diagram, like a drag does. A wheel sends a stream of these: only the first one
        // takes the camera over, since that samples the rendered position, which lags behind while it eases.
        panBy: function (dx, dy) {
          if (state.scale <= 1) return;
          if (state.mode !== 'manual') interruptCamera();
          state.x += dx;
          state.y += dy;
          apply();
        },
        reset: reset,
        reveal: reveal,
        centerAt: centerAt,
        logicalViewport: logicalViewport,
        sync: syncSemantic,
        state: function () { return { scale: state.scale, x: state.x, y: state.y, mode: state.mode }; }
      };
    })();
