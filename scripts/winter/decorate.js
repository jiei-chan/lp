(() => {
  const mobile = matchMedia('(max-width:768px)');
  // Keep the snow still and outside the headline and product area.
  const sky = document.querySelector('#winter .sky');
  function decorate() {
    sky.replaceChildren();
    const isNewYear = document.getElementById('winter').dataset.phase === 'newyear';
    let seed = 25;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const count = mobile.matches ? 105 : 250;
    for (let i = 0; i < count; i++) {
      const x = random() * 100;
      const y = random() * 100;
      if (mobile.matches ? (x < 59 && y < 31) || (x > 24 && y > 20) || y > 76
                         : (x > 4 && x < 50 && y > 14 && y < 80) || (x > 52 && x < 96 && y > 6)) continue;
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', x + '%');
      dot.setAttribute('cy', y + '%');
      dot.setAttribute('r', String((.5 + random() ** 3 * 2.4) * (mobile.matches ? .65 : 1)));
      dot.style.opacity = String(.22 + random() * .56);
      dot.style.fill = 'white';
      sky.append(dot);
    }
    const glow = mobile.matches
      ? [[73,12,6],[91,14,3],[82,19,4],[99,33,8],[97,48,3],[13,43,3],[7,55,5],[43,6,2]]
      : [[67,19,7],[93,8,5],[96,32,7],[51,13,4],[38,73,8],[6,76,4]];
    for (const [x,y,r] of glow) {
      const light = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      light.setAttribute('cx', x + '%');
      light.setAttribute('cy', y + '%');
      light.setAttribute('r', String(r));
      light.style.fill = '#fff3';
      light.style.filter = 'blur(' + r / 2 + 'px)';
      sky.append(light);
    }
    const accents = mobile.matches
      ? [[68,5,.72],[96,8,.53],[87,16,.55],[92,22,.48],[35,2.5,.46],[25,55,.55],[22,49,.38],[37,69,.44],[65,12,.2],[58,24,.34]]
      : [[4,18,1.1],[43,13,.9],[46,49,.8],[36,73,1],[3,69,.92],[95,17,1.2],[97,45,.8],[54,6,.64]];
    accents.forEach(([x,y,scale], i) => {
      const item = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      item.setAttribute('href', i % 2 ? '#star' : isNewYear ? '#bloom' : '#flake');
      item.style.fill = '#fff3db';
      const origin = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      origin.setAttribute('x', x + '%');
      origin.setAttribute('y', y + '%');
      origin.style.overflow = 'visible';
      item.style.color = '#dbf8ff88';
      item.style.transformBox = 'fill-box';
      item.style.transformOrigin = 'center';
      item.style.transform = 'scale(' + (isNewYear && !(i % 2) ? scale * .58 : scale) + ')';
      origin.append(item);
      sky.append(origin);
    });
  }
  decorate();
  mobile.addEventListener('change', decorate);
})();
