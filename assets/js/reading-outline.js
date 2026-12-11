(function () {
  function init() {
    var menu = document.querySelector('.js-toc-menu');
    var content = document.querySelector('.page__content');
    if (!menu || !content) return;
    var aside = menu.closest('aside');
    var position = document.querySelector('.reading-position');
    // Two meaningful levels keep large references usable.
    var headings = Array.from(content.querySelectorAll('h2, h3'));
    if (!headings.length) { aside.hidden = true; return; }
    var links = headings.map(function (heading, index) {
      if (!heading.id) {
        var id = 'section-' + index;
        while (document.getElementById(id)) id += '-section';
        heading.id = id;
      }
      var item = document.createElement('li');
      item.className = 'toc__item toc__item--' + heading.tagName.toLowerCase();
      var link = document.createElement('a');
      link.href = '#' + encodeURIComponent(heading.id);
      link.textContent = heading.textContent;
      item.appendChild(link); menu.appendChild(item);
      return link;
    });
    var active = -1;
    var pending = false;
    function update() {
      pending = false;
      var masthead = document.querySelector('.masthead');
      var offset = (masthead ? masthead.getBoundingClientRect().height : 64) + 24;
      document.documentElement.style.setProperty('--reading-header-height', (offset - 24) + 'px');
      var current = 0;
      headings.forEach(function (heading, index) {
        if (heading.getBoundingClientRect().top <= offset + 12) current = index;
      });
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) current = headings.length - 1;
      var rect = content.getBoundingClientRect();
      position.hidden = rect.top > offset || rect.bottom < offset;
      if (current === active) return;
      if (active >= 0) links[active].removeAttribute('aria-current');
      active = current;
      links[active].setAttribute('aria-current', 'location');
      position.querySelector('span').textContent = headings[active].textContent;
      // Scroll only the outline itself; never move the reader's page.
      var nav = aside.querySelector('.toc');
      var linkRect = links[active].getBoundingClientRect();
      var navRect = nav.getBoundingClientRect();
      if (window.matchMedia('(min-width: 1100px)').matches && (linkRect.top < navRect.top + 40 || linkRect.bottom > navRect.bottom)) {
        nav.scrollTop += linkRect.top - navRect.top - nav.clientHeight / 2;
      }
    }
    function schedule() { if (!pending) { pending = true; requestAnimationFrame(update); } }
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('hashchange', schedule);
    window.addEventListener('load', schedule);
    if (window.ResizeObserver) new ResizeObserver(schedule).observe(content);
    update();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
