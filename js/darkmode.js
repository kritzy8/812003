/*var switchtheme = document.getElementById("switchtheme");

switchtheme.onclick = function () {
    document.body.classList.toggle("light-theme");
};
*/
// Every element gets the same fade while the theme changes. Without this, each element
// uses its own transition (or none), so some colors change sooner than others.
// The rule is added here so every page that uses this script gets it.
const fadeStyle = document.createElement('style');
fadeStyle.textContent =
    '.theme-switching, .theme-switching *, .theme-switching *::before, .theme-switching *::after {' +
    'transition: background-color 300ms ease, color 300ms ease, border-color 300ms ease,' +
    ' box-shadow 300ms ease, fill 300ms ease, stroke 300ms ease, text-shadow 300ms ease,' +
    ' text-decoration-color 300ms ease, rotate 300ms ease !important; }';
document.head.appendChild(fadeStyle);

let fadeTimer;
const withFade = (change) => {
    document.documentElement.classList.add('theme-switching');
    change();
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => document.documentElement.classList.remove('theme-switching'), 400);
};

let lightMode = localStorage.getItem('lightMode');
const lightModeToggle = document.querySelector('#switchtheme');

const enableLightMode = () => {
    document.body.classList.add('light-theme');
    localStorage.setItem('lightMode','enable');
};

const disableLightMode = () => {
    document.body.classList.remove('light-theme');
    localStorage.setItem('lightMode',null);
};

// The saved theme is applied straight away, without a fade.
if (lightMode === 'enable') {
    enableLightMode();
}

lightModeToggle.addEventListener('click', () => {
    lightMode = localStorage.getItem('lightMode');
    withFade(lightMode !== 'enable' ? enableLightMode : disableLightMode);
});
