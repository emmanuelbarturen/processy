    /* ============================================================
       Process Frame — an interactive embed a host loads in an iframe.
       It shows only the diagram with the host's style, motion and theme,
       and adds one discreet theme button that stores nothing.
       ============================================================ */
    Archify.processFrame = (function () {
      var html = document.documentElement;
      var active = html.getAttribute('data-frame') === 'process';
      var container = document.querySelector('.diagram-container');
      if (!active || !container) return { active: active };

      var button = document.createElement('button');
      button.type = 'button';
      button.id = 'frame-theme';
      button.setAttribute('aria-label', viewerText('viewer.frame.theme'));
      button.title = viewerText('viewer.frame.theme');
      button.addEventListener('click', function () { Archify.theme.toggle(); });
      container.appendChild(button);

      return { active: active };
    })();
