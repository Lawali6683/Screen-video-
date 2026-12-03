const num = document.getElementById('n');
let count = 3;

function show() {
  num.textContent = count;
  num.classList.remove('pop');
  void num.offsetWidth;
  num.classList.add('pop');
}

show();

const timer = setInterval(() => {
  count -= 1;
  if (count <= 0) {
    clearInterval(timer);
    num.textContent = '';
    window.api.countdownDone();
    return;
  }
  show();
}, 1000);