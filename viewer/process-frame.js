    /* ============================================================
       Process Frame — an interactive embed a host loads in an iframe.
       It shows only the diagram with the host's style, motion and theme,
       and adds one discreet theme button that stores nothing. The host
       drives it with postMessage: per-step live state painted on the nodes.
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

      function clear() {
        Array.prototype.forEach.call(svg.querySelectorAll('.frame-detail, .frame-here, .frame-pulse'), function (el) {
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

      function paintNode(id, entry) {
        var g = nodes[id];
        var box = shapeBox(g);
        labels[id] = g.getAttribute('aria-label');
        g.setAttribute('data-frame-tone', entry.tone);
        var spoken = [labels[id] || g.getAttribute('data-node-label') || id, entry.stateLabel || entry.detail, entry.here];
        g.setAttribute('aria-label', spoken.filter(Boolean).join(', '));
        if (!box) return;
        if (entry.detail) {
          // Under the shape, or under the node's own label when that sits below it (events, gateways).
          var bottom = box.y + box.height;
          var label = g.querySelector(':scope > text');
          if (label) {
            try { var lb = label.getBBox(); if (lb.height && lb.y + lb.height > bottom) bottom = lb.y + lb.height; } catch (_) {}
          }
          var detail = svgEl('text', { 'class': 'frame-detail', x: box.x + box.width / 2, y: bottom + 12, 'text-anchor': 'middle' });
          g.appendChild(detail);
          fit(detail, entry.detail, box.width + 40);
        }
        if (entry.here) {
          g.setAttribute('data-frame-here', entry.hereStill ? 'still' : 'live');
          var pill = svgEl('g', { 'class': 'frame-here' });
          var rect = svgEl('rect', { rx: 6, height: 13 });
          var word = svgEl('text', { y: box.y - 6 });
          word.textContent = entry.here;
          pill.appendChild(rect);
          pill.appendChild(word);
          g.appendChild(pill);
          var width = (word.getComputedTextLength ? word.getComputedTextLength() : 0) + 10;
          var left = box.x + box.width - width / 2;
          word.setAttribute('x', left + 5);
          rect.setAttribute('x', left);
          rect.setAttribute('y', box.y - 15.5);
          rect.setAttribute('width', width);
          if (!entry.hereStill) (incoming[id] || []).forEach(function (edge) {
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

      function state() {
        return JSON.parse(JSON.stringify(current));
      }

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
        }
        // 'select' is handled by the step card.
      }

      function emit(type, data) {
        var message = { channel: CHANNEL, type: type };
        if (data) Object.keys(data).forEach(function (key) { message[key] = data[key]; });
        try { window.parent.postMessage(message, '*'); } catch (error) { report(error); }
      }

      window.addEventListener('message', function (event) {
        if (event.source !== window.parent || !event.data || event.data.channel !== CHANNEL) return;
        receive(event.data);
      });
      emit('ready');

      return {
        active: active,
        receive: receive,
        state: state,
        stateOf: function (id) { return Object.prototype.hasOwnProperty.call(current.nodes, id) ? state().nodes[id] : null; },
        onState: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
        emit: emit
      };
    })();
