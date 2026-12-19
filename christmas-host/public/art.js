// Fixed positions keep the snow still when scores change.
const sparkle = '<path fill="#ffda8b" d="M0-10 2-2 8 0 2 2 0 10-2 2-8 0-2-2Z"/>';
const holly = `<svg class="holly" viewBox="-5 0 83 61" aria-hidden="true">
  <path fill="#68b27d" d="M55 39Q53 21 63 13 48 15 30 1 32 19 23 24 36 27 38 40Z"/>
  <path fill="#3a925f" d="M50 43Q34 29 28 14 21 27 0 26 17 37 14 46 27 41 37 52Z"/>
  <path stroke="#bbd793" stroke-width="2" d="M53 43 35 11M47 44 17 33" fill="none"/>
  <g fill="#ed4942" stroke="#9a3030" stroke-width="1.2"><circle cx="47" cy="45" r="10"/><circle cx="59" cy="32" r="10"/><circle cx="65" cy="49" r="10"/></g>
  <path d="M42 43l2-3m10-10 2-3m4 20 2-3" stroke="#ffb683" stroke-linecap="round" stroke-width="3"/>
</svg>`;

function lights() {
  let garland = '<path d="M-10 10 Q155 175 446 -25" fill="none" stroke="#031c1b" stroke-width="4"/>';
  for (let i=1; i<=15; i++) {
    const t=i/16, u=1-t;
    const x=-10*u*u + 310*t*u + 446*t*t;
    const y=10*u*u + 350*t*u -25*t*t;
    const color=['#ffcb59','#ff6054','#ffeaa6','#72d9b3'][i%4];
    garland += `<g transform="translate(${x} ${y}) rotate(${(i%3)*15-16})">
      <rect x="-4" y="-1" width="8" height="10" rx="2" fill="#0b1716"/>
      <ellipse cy="15" rx="5.8" ry="9" fill="${color}" style="filter:drop-shadow(0 0 8px ${color})"/>
      <ellipse cy="14" rx="2" ry="5" fill="#fffcdd" opacity=".87"/></g>`;
  }
  return `<svg viewBox="0 0 450 125">${garland}</svg>`;
}

export function decorate() {
  const heading = document.querySelector('#board h1');
  heading.insertAdjacentHTML('afterbegin', holly);
  heading.insertAdjacentHTML('beforeend', holly);
  let snow = '';
  for(let i=1; i<=225; i++) {
    const x=800+Math.sin(i*519.9)*800, y=(i*173.71)%900;
    const dot = `<circle r="${1+i%4*.5}" opacity="${.24+i%7*.1}" fill="#fffcde"/>`;
    snow += `<g transform="translate(${x} ${y})">${i%11===0 ? sparkle : dot}</g>`;
  }
  document.getElementById('sky').innerHTML = `<div class="village"></div>
    <svg class="snow" viewBox="0 0 1600 900" preserveAspectRatio="none">${snow}</svg>
    <div class="lights">${lights()}${lights()}</div>`;
}
