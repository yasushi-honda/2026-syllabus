// JLPT対策ページ用のクイズ。答えの判定はこのページの中だけで行い、どこにも保存・送信しない。
// 問題データは、ページの <script type="application/json" id="jlpt-bank"> に入っている。
(function () {
  'use strict';

  var bankEl = document.getElementById('jlpt-bank');
  var root = document.getElementById('jlpt-root');
  if (!bankEl || !root) return;

  var bank = JSON.parse(bankEl.textContent);
  var TEST_MINUTES = parseInt(root.getAttribute('data-test-minutes'), 10) || 40;
  var mode = 'practice';      // 'practice'（1問ずつ答え合わせ）か 'test'（最後に採点）
  var picked = {};            // テストモードで選んだ番号 {問のindex: 1〜4}
  var submitted = false;
  var timerId = null;
  var remain = 0;

  var modeBar = document.getElementById('jlpt-modebar');
  var board = document.getElementById('jlpt-board');
  var summary = document.getElementById('jlpt-summary');

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function fmt(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function stopTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
  }

  function render() {
    stopTimer();
    submitted = false;
    picked = {};
    summary.hidden = true;
    summary.innerHTML = '';
    board.innerHTML = '';
    var lastSec = null;
    var set = null;
    bank.forEach(function (q, i) {
      if (q.sec !== lastSec) {
        board.appendChild(el('h3', 'jq-sec', q.sec));
        set = el('div', 'quiz-set');
        board.appendChild(set);
        lastSec = q.sec;
      }
      set.appendChild(buildQuestion(q, i));
    });
    var bar = document.getElementById('jlpt-actionbar');
    bar.innerHTML = '';
    if (mode === 'test') {
      var timer = el('p', 'jq-timer', '');
      timer.id = 'jlpt-timer';
      timer.setAttribute('aria-live', 'off');
      bar.appendChild(timer);
      var go = el('button', 'vz-btn', '採点する');
      go.type = 'button';
      go.addEventListener('click', function () { grade(false); });
      bar.appendChild(go);
      remain = TEST_MINUTES * 60;
      timer.textContent = '残り時間 ' + fmt(remain);
      timerId = setInterval(function () {
        remain -= 1;
        timer.textContent = '残り時間 ' + fmt(Math.max(remain, 0));
        if (remain <= 0) { grade(true); }
      }, 1000);
    } else {
      bar.appendChild(el('p', 'jq-note', '選ぶと、すぐに答え合わせが出ます。何度でも、もう一度できます。'));
    }
  }

  function buildQuestion(q, i) {
    var box = el('div', 'quiz jq-q');
    box.id = 'q' + (i + 1);
    var p = el('p', 'quiz-q');
    var num = el('span', 'quiz-q-num', 'Q' + (i + 1));
    var stem = el('span', 'jq-stem');
    stem.setAttribute('translate', 'no');
    stem.innerHTML = q.stem;   // データはこのリポジトリに書いたもの（利用者の入力ではない）
    p.appendChild(num);
    p.appendChild(stem);
    box.appendChild(p);
    var type = el('p', 'jq-type', q.type);
    box.appendChild(type);

    var choices = el('div', 'quiz-choices');
    var buttons = [];
    q.choices.forEach(function (c, k) {
      var b = el('button', 'quiz-choice');
      b.type = 'button';
      b.setAttribute('translate', 'no');
      var mark = el('span', 'quiz-choice-mark', String(k + 1));
      var txt = el('span', '', c);
      b.appendChild(mark);
      b.appendChild(txt);
      b.addEventListener('click', function () { choose(i, k + 1, box, buttons); });
      buttons.push(b);
      choices.appendChild(b);
    });
    box.appendChild(choices);

    var fb = el('div', 'quiz-feedback');
    fb.hidden = true;
    var res = el('p', 'quiz-result', '');
    var exp = el('p', 'jq-exp', q.exp);
    fb.appendChild(res);
    fb.appendChild(exp);
    box.appendChild(fb);
    return box;
  }

  function choose(i, n, box, buttons) {
    if (submitted) return;
    var q = bank[i];
    if (mode === 'practice') {
      var ok = n === q.ans;
      buttons.forEach(function (b, k) {
        b.disabled = true;
        if (k + 1 === q.ans) b.classList.add('is-correct');
      });
      if (!ok) buttons[n - 1].classList.add('is-wrong');
      var fb = box.querySelector('.quiz-feedback');
      fb.querySelector('.quiz-result').textContent = ok ? '正解です' : '不正解です（正解: ' + q.ans + '）';
      fb.hidden = false;
    } else {
      picked[i] = n;
      buttons.forEach(function (b, k) {
        b.classList.toggle('is-picked', k + 1 === n);
        b.setAttribute('aria-pressed', k + 1 === n ? 'true' : 'false');
      });
    }
  }

  function grade(byTimer) {
    if (submitted) return;
    submitted = true;
    stopTimer();
    var total = 0, right = 0;
    var bySec = {};
    var order = [];
    bank.forEach(function (q, i) {
      var box = document.getElementById('q' + (i + 1));
      var buttons = box.querySelectorAll('.quiz-choice');
      var n = picked[i];
      var ok = n === q.ans;
      buttons.forEach(function (b, k) {
        b.disabled = true;
        b.classList.remove('is-picked');
        if (k + 1 === q.ans) b.classList.add('is-correct');
      });
      if (n && !ok) buttons[n - 1].classList.add('is-wrong');
      var fb = box.querySelector('.quiz-feedback');
      fb.querySelector('.quiz-result').textContent = ok ? '正解です' : (n ? '不正解です（正解: ' + q.ans + '）' : '答えていません（正解: ' + q.ans + '）');
      fb.hidden = false;
      total += 1;
      if (ok) right += 1;
      if (!bySec[q.sec]) { bySec[q.sec] = { r: 0, t: 0 }; order.push(q.sec); }
      bySec[q.sec].t += 1;
      if (ok) bySec[q.sec].r += 1;
    });
    var h = el('h3', '', byTimer ? '時間になりました。結果' : '結果');
    summary.appendChild(h);
    summary.appendChild(el('p', 'jq-score', right + ' / ' + total + ' 問 正解'));
    var ul = el('ul', 'jq-secs');
    order.forEach(function (s) {
      ul.appendChild(el('li', '', s + '：' + bySec[s].r + ' / ' + bySec[s].t));
    });
    summary.appendChild(ul);
    summary.appendChild(el('p', 'jq-note', 'この点数は、本番の試験の得点とは関係ありません。まちがえた問題の解説を読んで、もう一度やってみましょう。'));
    summary.hidden = false;
    summary.scrollIntoView({ block: 'start' });
  }

  function setMode(m) {
    mode = m;
    Array.prototype.forEach.call(modeBar.querySelectorAll('button'), function (b) {
      var on = b.getAttribute('data-mode') === m;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-on', on);
    });
    render();
  }

  Array.prototype.forEach.call(modeBar.querySelectorAll('button'), function (b) {
    b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); });
  });
  document.getElementById('jlpt-reset').addEventListener('click', function () { render(); });

  setMode('practice');
})();
