    /* ============================================================
       Process Frame — an interactive embed a host loads in an iframe.
       It shows only the diagram with the host's style, motion and theme,
       and adds one discreet theme button that stores nothing. The host
       drives it with postMessage: per-step live state painted on the nodes,
       and may add its own menu after the zoom stepper to zoom, fit or open the minimap.
       Choosing a step opens a small card about it and tells the host.
       ============================================================ */
    Archify.processFrame = (function () {
      var CHANNEL = 'processy-frame';
      var SVG_NS = 'http://www.w3.org/2000/svg';
      var TONES = ['neutral', 'agent', 'human', 'done', 'done_late', 'near_deadline', 'overdue', 'pending', 'external'];
      var html = document.documentElement;
      var active = html.getAttribute('data-frame') === 'process';
      var container = document.querySelector('.diagram-container');
      var svg = container && container.querySelector('svg');
      if (!active || !container || !svg) return { active: active };

      var button = document.createElement('button');
      button.type = 'button';
      button.id = 'frame-theme';
      button.setAttribute('aria-label', viewerText('viewer.frame.theme'));
      button.title = viewerText('viewer.frame.theme');
      button.addEventListener('click', function () { Archify.theme.toggle(); });
      container.appendChild(button);

      // The drawing's box on screen: everything in the svg but its style and definitions.
      function drawingBox() {
        var box = null;
        Array.prototype.forEach.call(svg.children, function (child) {
          if (/^(defs|style|title|desc)$/i.test(child.tagName)) return;
          var r = child.getBoundingClientRect();
          if (!r.width && !r.height) return;
          box = box
            ? { left: Math.min(box.left, r.left), top: Math.min(box.top, r.top), right: Math.max(box.right, r.right), bottom: Math.max(box.bottom, r.bottom) }
            : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        });
        return box;
      }

      var zoomNav = container.querySelector('.diagram-nav');

      // The theme button and the zoom stepper line up with the drawing's right edge, and the host gets the box to line up its own controls.
      function align() {
        var box = drawingBox();
        if (!box) return;
        button.style.right = Math.max(0, container.getBoundingClientRect().right - box.right) + 'px';
        if (zoomNav) zoomNav.style.right = button.style.right;
        emit('bounds', { left: box.left, top: box.top, right: box.right, bottom: box.bottom });
      }

      // A drawing wider than the frame opens zoomed to the frame's height with its start in view; the rest pans
      // sideways. A frame that changes size fits again until the person zooms.
      var fittedScale = null;
      function fitHeight() {
        var view = Archify.view;
        var box = svg.viewBox && svg.viewBox.baseVal;
        if (!view || !box || !box.width || !box.height) return;
        if (fittedScale !== null && Math.abs(view.state().scale - fittedScale) > 0.001) return;
        var width = svg.clientWidth || 1;
        var height = svg.clientHeight || 1;
        var base = Math.min(width / box.width, height / box.height);
        var scale = Math.min(3, height / (box.height * base));
        // The fit lands at once: the camera's zoom transition would show the frame opening.
        svg.style.transition = 'none';
        if (scale < 1.02) {
          if (view.state().scale !== 1) view.reset({ automatic: true });
        } else {
          var offsetX = (width - box.width * base) / 2;
          view.centerAt(box.x + (width / (2 * scale) - offsetX) / base, box.y + box.height / 2, { scale: scale, instant: true });
        }
        void svg.getBoundingClientRect();
        svg.style.transition = '';
        fittedScale = view.state().scale;
      }

      // A host may ask for a menu button after the zoom stepper. Clicking it hands the host the button's box, and
      // the host opens its own menu there; the menu drives the frame with zoom, fit and minimap messages.
      var menuButton = null;
      function addMenu(label, open) {
        if (!zoomNav) return;
        if (!menuButton) {
          menuButton = document.createElement('button');
          menuButton.type = 'button';
          menuButton.id = 'frame-menu';
          menuButton.setAttribute('aria-haspopup', 'menu');
          var icon = document.createElement('span');
          icon.className = 'diagram-nav-icon chevron';
          icon.setAttribute('aria-hidden', 'true');
          menuButton.appendChild(icon);
          menuButton.addEventListener('click', function () {
            var r = menuButton.getBoundingClientRect();
            emit('menu', { left: r.left, top: r.top, right: r.right, bottom: r.bottom });
          });
          zoomNav.appendChild(menuButton);
        }
        menuButton.setAttribute('aria-label', label);
        menuButton.title = label;
        menuButton.setAttribute('aria-expanded', open ? 'true' : 'false');
      }

      // The host learns whether the minimap is open, whoever opened or closed it.
      var radarTrigger = document.getElementById('btn-overview-map');
      if (radarTrigger && window.MutationObserver) {
        new MutationObserver(function () {
          emit('minimap', { open: radarTrigger.hasAttribute('data-radar-requested') });
        }).observe(radarTrigger, { attributes: true, attributeFilter: ['data-radar-requested'] });
      }

      // Host ids are looked up in these maps, never spliced into a selector.
      var nodes = Object.create(null);
      var incoming = Object.create(null);
      Array.prototype.forEach.call(svg.querySelectorAll('g[data-node-id]'), function (g) {
        nodes[g.getAttribute('data-node-id')] = g;
      });
      Array.prototype.forEach.call(svg.querySelectorAll('g[data-edge-to]'), function (g) {
        var kind = g.getAttribute('data-bpmn-edge');
        if (kind !== 'sequence' && kind !== 'message') return;
        var to = g.getAttribute('data-edge-to');
        (incoming[to] = incoming[to] || []).push(g);
      });

      var current = { nodes: {} };
      var labels = Object.create(null);
      var listeners = [];

      // Rethrows outside the current call: the caller keeps going and the error still reaches the console.
      function report(error) {
        setTimeout(function () { throw error; });
      }
      function isPlain(value) {
        return Object.prototype.toString.call(value) === '[object Object]';
      }
      function text(value) {
        return typeof value === 'string' ? value.trim().slice(0, 80) : '';
      }

      // Keeps only known fields of known nodes; the result replaces the old state.
      function sanitize(input) {
        var out = {};
        Object.keys(input).forEach(function (id) {
          var entry = input[id];
          if (!nodes[id] || !isPlain(entry)) return;
          var clean = { tone: TONES.indexOf(entry.tone) >= 0 ? entry.tone : 'neutral' };
          ['detail', 'stateLabel', 'here'].forEach(function (key) {
            var value = text(entry[key]);
            if (value) clean[key] = value;
          });
          if (entry.hereStill === true) clean.hereStill = true;
          var action = isPlain(entry.action) ? text(entry.action.label) : '';
          if (action) clean.action = { label: action };
          var marker = entry.marker;
          if (isPlain(marker) && marker.icon === 'clock' && TONES.indexOf(marker.tone) >= 0) {
            clean.marker = { icon: 'clock', tone: marker.tone };
            if (marker.sign === 'check' || marker.sign === 'alert') clean.marker.sign = marker.sign;
            var markerLabel = text(marker.label);
            if (markerLabel) clean.marker.label = markerLabel;
          }
          out[id] = clean;
        });
        return { nodes: out };
      }

      function svgEl(name, attrs) {
        var el = document.createElementNS(SVG_NS, name);
        Object.keys(attrs).forEach(function (key) { el.setAttribute(key, attrs[key]); });
        return el;
      }
      function shapeBox(g) {
        var shape = g.querySelector('[data-animate="node"]') || g;
        try { return shape.getBBox(); } catch (_) { return null; }
      }
      // Shortens an SVG text node with "…" until it fits the width.
      function fit(el, value, width) {
        el.textContent = value;
        if (typeof el.getComputedTextLength !== 'function') return;
        while (value.length > 1 && el.getComputedTextLength() > width) {
          value = value.slice(0, -1);
          el.textContent = value.replace(/\s+$/, '') + '…';
        }
      }

      // A host marker: a 14px clock in its own tone, with an optional check or alert badge, drawn at (x,y).
      function markerGlyph(marker, x, y) {
        var g = svgEl('g', { 'class': 'frame-marker-glyph', 'data-frame-tone': marker.tone });
        var cx = x + 7;
        var cy = y + 7;
        g.appendChild(svgEl('circle', { 'class': 'frame-marker-ring', cx: cx, cy: cy, r: 6 }));
        g.appendChild(svgEl('path', { 'class': 'frame-marker-hands', d: 'M' + cx + ' ' + (cy - 3.5) + 'V' + cy + 'H' + (cx + 2.5) }));
        if (marker.sign) {
          var bx = cx + 5.5;
          var by = cy + 5.5;
          g.appendChild(svgEl('circle', { 'class': 'frame-marker-badge', cx: bx, cy: by, r: 4 }));
          g.appendChild(svgEl('path', { 'class': 'frame-marker-sign', d: marker.sign === 'check' ? 'M' + (bx - 2) + ' ' + by + 'l1.5 1.5l2.5 -3' : 'M' + bx + ' ' + (by - 2.2) + 'v2.4M' + bx + ' ' + (by + 2) + 'v0.1' }));
        }
        return g;
      }

      function clear(again) {
        Array.prototype.forEach.call(svg.querySelectorAll(again ? '.frame-detail, .frame-here, .frame-marker' : '.frame-detail, .frame-here, .frame-marker, .frame-pulse'), function (el) {
          el.parentNode.removeChild(el);
        });
        Object.keys(labels).forEach(function (id) {
          if (labels[id] === null) nodes[id].removeAttribute('aria-label');
          else nodes[id].setAttribute('aria-label', labels[id]);
          nodes[id].removeAttribute('data-frame-tone');
          nodes[id].removeAttribute('data-frame-here');
        });
        labels = Object.create(null);
      }

      function paintNode(id, entry, again) {
        var g = nodes[id];
        var box = shapeBox(g);
        labels[id] = g.getAttribute('aria-label');
        g.setAttribute('data-frame-tone', entry.tone);
        var spoken = [labels[id] || g.getAttribute('data-node-label') || id, entry.stateLabel || entry.detail, entry.marker && entry.marker.label, entry.here];
        g.setAttribute('aria-label', spoken.filter(Boolean).join(', '));
        if (!box) return;
        var label = g.querySelector(':scope > text');
        var lb = null;
        if (label) {
          try { lb = label.getBBox(); if (!lb.height) lb = null; } catch (_) {}
        }
        if (entry.marker) {
          // In the task-type icon's corner, over that icon; other shapes have no such corner to cover.
          var badge = svgEl('g', { 'class': 'frame-marker' });
          var kind = g.getAttribute('data-bpmn-kind');
          if (kind === 'task' || kind === 'subprocess') badge.appendChild(svgEl('rect', { 'class': 'frame-marker-bg', x: box.x + 3, y: box.y + 3, width: 21, height: 21, rx: 5 }));
          badge.appendChild(markerGlyph(entry.marker, box.x + 5, box.y + 5));
          g.appendChild(badge);
        }
        if (entry.detail) {
          // Under the shape, or under the node's own label when that sits below it (events, gateways).
          var bottom = box.y + box.height;
          if (lb && lb.y + lb.height > bottom) bottom = lb.y + lb.height;
          var detail = svgEl('text', { 'class': 'frame-detail', x: box.x + box.width / 2, y: bottom + 12, 'text-anchor': 'middle' });
          g.appendChild(detail);
          fit(detail, entry.detail, box.width + 40);
        }
        if (entry.here) {
          g.setAttribute('data-frame-here', entry.hereStill ? 'still' : 'live');
          // Above the shape, or above the node's own label when that sits above it.
          var top = lb && lb.y < box.y ? lb.y : box.y;
          var pill = svgEl('g', { 'class': 'frame-here' });
          var rect = svgEl('rect', { rx: 6, height: 13 });
          var word = svgEl('text', { y: top - 6 });
          word.textContent = entry.here;
          pill.appendChild(rect);
          pill.appendChild(word);
          g.appendChild(pill);
          var width = (word.getComputedTextLength ? word.getComputedTextLength() : 0) + 10;
          var left = box.x + (box.width - width) / 2;
          word.setAttribute('x', left + 5);
          rect.setAttribute('x', left);
          rect.setAttribute('y', top - 15.5);
          rect.setAttribute('width', width);
          if (!entry.hereStill && !again) (incoming[id] || []).forEach(function (edge) {
            var path = edge.querySelector('path');
            if (!path) return;
            edge.appendChild(svgEl('path', { 'class': 'frame-pulse', d: path.getAttribute('d'), pathLength: 100, 'data-frame-tone': entry.tone }));
          });
        }
      }

      function paint() {
        clear();
        Object.keys(current.nodes).forEach(function (id) { paintNode(id, current.nodes[id]); });
        listeners.forEach(function (fn) {
          try { fn(state()); } catch (error) { report(error); }
        });
      }

      // Geometry is measured at paint time, so a hidden frame or a late font needs the same state laid out again.
      // It is silent: no listeners, no host message, and the arrival pulse already running is kept.
      function layout() {
        clear(true);
        fitHeight();
        Object.keys(current.nodes).forEach(function (id) { paintNode(id, current.nodes[id], true); });
        align();
      }

      function state() {
        return JSON.parse(JSON.stringify(current));
      }

      /* ---- Step card: what a person sees after choosing a step ---- */
      var STEP_KINDS = ['task', 'event', 'gateway', 'subprocess'];
      var selectedId = null;
      var card = document.createElement('div');
      card.id = 'frame-card';
      card.hidden = true;
      card.tabIndex = -1;
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-labelledby', 'frame-card-title');
      container.appendChild(card);

      // Zoomed in, the camera pans on any press inside the container and captures the pointer, which swallows
      // the click. Presses on the card and on the theme button are not pans.
      [card, button].forEach(function (control) {
        control.addEventListener('pointerdown', function (event) { event.stopPropagation(); });
      });

      function selectable(id) {
        return !!nodes[id] && STEP_KINDS.indexOf(nodes[id].getAttribute('data-bpmn-kind')) >= 0;
      }
      // Non-steps leave the tab order and stop announcing as buttons.
      Object.keys(nodes).forEach(function (id) {
        if (selectable(id)) return;
        ['tabindex', 'role', 'aria-pressed'].forEach(function (name) { nodes[id].removeAttribute(name); });
      });
      // A single-drilldown node is wrapped in a native link; without href it neither navigates nor takes focus.
      Array.prototype.forEach.call(svg.querySelectorAll('a[data-archify-drilldown]'), function (a) {
        a.removeAttribute('href');
        a.removeAttribute('aria-label');
      });

      function el(tag, className, value) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (value) node.textContent = value;
        return node;
      }
      // The label of the lane whose rectangle contains the node's centre.
      function laneOf(g) {
        var box = shapeBox(g);
        var found = '';
        if (!box) return found;
        var x = box.x + box.width / 2;
        var y = box.y + box.height / 2;
        Array.prototype.forEach.call(svg.querySelectorAll('g[data-bpmn-lane]'), function (lane) {
          var rect = lane.querySelector('rect');
          var title = lane.querySelector('text');
          if (!rect || !title) return;
          try { var r = rect.getBBox(); } catch (_) { return; }
          if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) found = Array.prototype.map.call(title.querySelectorAll('tspan'), function (t) { return t.textContent.trim(); }).filter(Boolean).join(' ') || title.textContent.trim();
        });
        return found;
      }

      function buildCard(id) {
        var g = nodes[id];
        card.textContent = '';
        var title = el('h4', '', g.getAttribute('data-node-label') || id);
        title.id = 'frame-card-title';
        card.appendChild(title);
        var actor = laneOf(g);
        if (actor) card.appendChild(el('p', 'frame-card-actor', actor));
        var explanation = Archify.explanations && Archify.explanations.node(id);
        if (explanation) {
          var body = el('div', 'frame-card-text');
          explanation.split(/\n\s*\n/).forEach(function (part) {
            if (part.trim()) body.appendChild(el('p', '', part.trim()));
          });
          card.appendChild(body);
        }
        var close = el('button', 'frame-card-close');
        close.type = 'button';
        close.setAttribute('aria-label', viewerText('viewer.frame.close'));
        close.title = viewerText('viewer.frame.close');
        close.addEventListener('click', function () { closeCard(true); });
        card.appendChild(close);
        syncCardState();
      }

      // The state chip and the action follow the host state; they are updated in place.
      function syncCardState() {
        var entry = current.nodes[selectedId] || {};
        var chip = card.querySelector('.frame-card-state');
        var action = card.querySelector('.frame-card-action');
        var words = entry.stateLabel || entry.detail;
        if (!words) { if (chip) card.removeChild(chip); }
        else {
          if (!chip) {
            chip = el('span', 'frame-card-state');
            card.insertBefore(chip, card.querySelector('.frame-card-text, .frame-card-action, .frame-card-close'));
          }
          chip.textContent = words;
          chip.setAttribute('data-frame-tone', entry.tone);
        }
        var legend = card.querySelector('.frame-card-marker');
        if (legend) card.removeChild(legend);
        if (entry.marker && entry.marker.label) {
          legend = el('p', 'frame-card-marker');
          var icon = svgEl('svg', { viewBox: '0 0 18 18', width: 18, height: 18, 'aria-hidden': 'true' });
          icon.appendChild(markerGlyph(entry.marker, 0, 0));
          legend.appendChild(icon);
          legend.appendChild(el('span', '', entry.marker.label));
          card.insertBefore(legend, card.querySelector('.frame-card-text, .frame-card-action, .frame-card-close'));
        }
        if (!entry.action) { if (action) card.removeChild(action); }
        else {
          if (!action) {
            action = el('button', 'frame-card-action');
            action.type = 'button';
            action.addEventListener('click', function () { emit('action', { id: selectedId }); });
            card.insertBefore(action, card.querySelector('.frame-card-close'));
          }
          action.textContent = entry.action.label;
        }
      }

      // Centred under the node with an 18px gap, else above it, else pinned to the top; 8px inside the frame.
      function placeCard() {
        var g = nodes[selectedId];
        if (!g) return;
        var r = g.getBoundingClientRect();
        var origin = container.getBoundingClientRect();
        var w = card.offsetWidth;
        var h = card.offsetHeight;
        var left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - 8 - w));
        var top = r.bottom + 18;
        if (top + h > window.innerHeight - 8) top = r.top - 18 - h >= 8 ? r.top - 18 - h : 8;
        card.style.left = (left - origin.left) + 'px';
        card.style.top = (top - origin.top) + 'px';
      }

      function mark(id, on) {
        var g = nodes[id];
        if (!g) return;
        if (on) g.setAttribute('data-frame-selected', '');
        else g.removeAttribute('data-frame-selected');
        if (g.hasAttribute('aria-pressed')) g.setAttribute('aria-pressed', on ? 'true' : 'false');
      }

      // `user` marks a person's action: it is announced to the host and moves focus.
      function openCard(id, user) {
        if (selectedId) mark(selectedId, false);
        selectedId = id;
        mark(id, true);
        buildCard(id);
        card.hidden = false;
        placeCard();
        if (user) {
          emit('select', { id: id });
          card.focus({ preventScroll: true });
        }
      }

      function closeCard(user) {
        if (!selectedId) return;
        var g = nodes[selectedId];
        var hadFocus = card.contains(document.activeElement);
        mark(selectedId, false);
        selectedId = null;
        card.hidden = true;
        card.textContent = '';
        if (user) emit('select', { id: null });
        if ((user || hadFocus) && g && g.isConnected) g.focus({ preventScroll: true });
      }

      svg.addEventListener('click', function (event) {
        if (container.getAttribute('data-just-panned') === 'true') return;
        var g = event.target.closest('g[data-node-id]');
        var id = g && g.getAttribute('data-node-id');
        if (id && selectable(id)) openCard(id, true);
        else closeCard(true);
      });
      svg.addEventListener('keydown', function (event) {
        var g = event.target.closest('g[data-node-id]');
        var id = g && g.getAttribute('data-node-id');
        if (!id || !selectable(id) || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        openCard(id, true);
      });
      document.addEventListener('keydown', function (event) {
        if (event.key !== 'Escape' || !selectedId) return;
        event.preventDefault();
        closeCard(true);
      });
      // Hovering a flow keeps it and the two steps it joins at full strength and dims the rest. Each flow
      // gets a wide invisible copy of its line, so a 1.5px stroke is easy to reach.
      var flows = Array.prototype.filter.call(svg.querySelectorAll('g[data-edge-from][data-edge-to]'), function (g) {
        var kind = g.getAttribute('data-bpmn-edge');
        return kind === 'sequence' || kind === 'message';
      });
      flows.forEach(function (g) {
        var path = g.querySelector('path');
        if (path) g.appendChild(svgEl('path', { 'class': 'frame-flow-hit', d: path.getAttribute('d') }));
      });
      function lightFlow(g) {
        Array.prototype.forEach.call(svg.querySelectorAll('[data-frame-lit]'), function (el) { el.removeAttribute('data-frame-lit'); });
        if (!g) { svg.removeAttribute('data-frame-flow'); return; }
        svg.setAttribute('data-frame-flow', '');
        [g, nodes[g.getAttribute('data-edge-from')], nodes[g.getAttribute('data-edge-to')]].forEach(function (el) {
          if (el) el.setAttribute('data-frame-lit', '');
        });
      }
      svg.addEventListener('pointerover', function (event) {
        var g = event.target.closest('g[data-edge-from][data-edge-to]');
        lightFlow(g && flows.indexOf(g) >= 0 ? g : null);
      });
      svg.addEventListener('pointerleave', function () { lightFlow(null); });

      // Ctrl or Cmd + wheel zooms one step per notch; browsers report a trackpad pinch the same way.
      // A sideways wheel, or Shift + wheel, pans a zoomed-in diagram. A plain vertical wheel is left to the host page.
      var wheelSum = 0;
      container.addEventListener('wheel', function (event) {
        if (!Archify.view) return;
        if (!(event.ctrlKey || event.metaKey)) {
          var dx = event.deltaX || (event.shiftKey ? event.deltaY : 0);
          if (!dx || Archify.view.state().scale <= 1) return;
          event.preventDefault();
          Archify.view.panBy(-dx, 0);
          if (selectedId) placeCard();
          return;
        }
        event.preventDefault();
        wheelSum += event.deltaY;
        if (Math.abs(wheelSum) < 40) return;
        if (wheelSum < 0) Archify.view.zoomIn();
        else Archify.view.zoomOut();
        wheelSum = 0;
        if (selectedId) placeCard();
      }, { passive: false });
      // A zoom button moves the drawing, so an open card follows its step.
      if (zoomNav) zoomNav.addEventListener('click', function () { if (selectedId) placeCard(); });
      window.addEventListener('resize', function () { layout(); if (selectedId) placeCard(); });
      // A frame shown after display:none changes size without a reliable window resize.
      if (window.ResizeObserver) new ResizeObserver(function () { layout(); if (selectedId) placeCard(); }).observe(container);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
      listeners.push(function () {
        if (!selectedId) return;
        // A new chip or action changes the card's height, so it is placed again.
        if (nodes[selectedId] && nodes[selectedId].isConnected) { syncCardState(); placeCard(); }
        else closeCard(true);
      });

      // The single entry for host messages; anything malformed is ignored silently.
      function receive(message) {
        if (!isPlain(message) || message.channel !== CHANNEL) return;
        if (message.type === 'state') {
          if (!isPlain(message.nodes)) return;
          current = sanitize(message.nodes);
          paint();
        } else if (message.type === 'theme') {
          if (message.theme !== 'light' && message.theme !== 'dark') return;
          if (html.getAttribute('data-theme') !== message.theme) Archify.theme.toggle();
        } else if (message.type === 'motion') {
          if (message.motion !== 'live' && message.motion !== 'still') return;
          if (Archify.motionGovernor) Archify.motionGovernor.setMode(message.motion, { persist: false });
        } else if (message.type === 'select') {
          if (message.id === null) closeCard(false);
          else if (typeof message.id === 'string' && selectable(message.id)) openCard(message.id, false);
        } else if (message.type === 'menu') {
          var label = text(message.label);
          if (label) addMenu(label, message.open === true);
        } else if (message.type === 'zoom') {
          if (typeof message.scale !== 'number' || !Number.isFinite(message.scale) || !Archify.view) return;
          Archify.view.zoomTo(message.scale);
        } else if (message.type === 'fit') {
          // Back to the opening view, which then follows the frame's size again.
          fittedScale = null;
          fitHeight();
        } else if (message.type === 'minimap') {
          if (typeof message.open !== 'boolean' || !Archify.radar) return;
          if (message.open) Archify.radar.open();
          else Archify.radar.close();
        }
      }

      // Opened on its own (no host), the page would only talk to itself.
      var embedded = window.parent !== window;
      function emit(type, data) {
        if (!embedded) return;
        var message = { channel: CHANNEL, type: type };
        if (data) Object.keys(data).forEach(function (key) { message[key] = data[key]; });
        try { window.parent.postMessage(message, '*'); } catch (error) { report(error); }
      }

      if (embedded) window.addEventListener('message', function (event) {
        if (event.source !== window.parent || !event.data || event.data.channel !== CHANNEL) return;
        receive(event.data);
      });
      fitHeight();
      emit('ready');
      align();

      return {
        active: active,
        receive: receive,
        state: state,
        stateOf: function (id) { return Object.prototype.hasOwnProperty.call(current.nodes, id) ? state().nodes[id] : null; },
        onState: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
        select: function (id) { receive({ channel: CHANNEL, type: 'select', id: id }); },
        selected: function () { return selectedId; },
        emit: emit
      };
    })();
