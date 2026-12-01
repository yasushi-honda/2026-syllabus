// JLPT対策ページ用のクイズ。答えの判定はこのページの中だけで行い、どこにも保存・送信しない。
// 問題データは、ページの <script type="application/json" id="jlpt-bank"> に入っている。
// 共通の app.js は、読み込み時に .quiz を探して判定の処理を付ける。このページの問題は後から作るので、
// 共通の処理とぶつからないように、クラス名は .quiz ではなく .jq-q を使う（見た目は同じ部品のクラスを借りる）。
(function () {
  'use strict';

  function init() {
    var bankEl = document.getElementById('jlpt-bank');
    var root = document.getElementById('jlpt-root');
    if (!bankEl || !root) return;

    var bank = JSON.parse(bankEl.textContent);
    var TEST_MINUTES = parseInt(root.getAttribute('data-test-minutes'), 10) || 40;
    var mode = 'practice';      // 'practice'（1問ずつ答え合わせ）か 'test'（最後に採点）
    var picked = {};            // テストモードで選んだ表示番号 {問のindex: 1〜4}
    var shown = [];             // 問ごとの選択肢の並び（元の番号0〜3の並べ替え）。表示のたびにシャッフルする
    var correctPos = [];        // 問ごとの正解の表示番号（1〜4）
    var submitted = false;
    var timerId = null;
    var tickFn = null;
    var deadline = 0;

    var modeBar = document.getElementById('jlpt-modebar');
    var board = document.getElementById('jlpt-board');
    var summary = document.getElementById('jlpt-summary');
    var bar = document.getElementById('jlpt-actionbar');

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
      if (tickFn) { document.removeEventListener('visibilitychange', tickFn); tickFn = null; }
    }

    function shuffled() {
      var a = [0, 1, 2, 3];
      for (var i = a.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = a[i]; a[i] = a[j]; a[j] = t;
      }
      return a;
    }

    function clear(node) {
      while (node.firstChild) node.removeChild(node.firstChild);
    }

    function render() {
      stopTimer();
      submitted = false;
      picked = {};
      shown = bank.map(shuffled);
      correctPos = bank.map(function (q, i) { return shown[i].indexOf(q.ans - 1) + 1; });
      summary.hidden = true;
      clear(summary);
      clear(board);
      clear(bar);
      bar.className = mode === 'test' ? 'is-test' : '';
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
      if (mode === 'test') {
        var timer = el('p', 'jq-timer', '');
        timer.id = 'jlpt-timer';
        bar.appendChild(timer);
        var go = el('button', '', '採点する');
        go.type = 'button';
        go.addEventListener('click', function () { grade(false); });
        bar.appendChild(go);
        // 残り時間は「終わる時刻」から計算する（タブが止まっても、時間が延びない）
        deadline = Date.now() + TEST_MINUTES * 60 * 1000;
        tickFn = function () {
          var left = deadline - Date.now();
          timer.textContent = '残り時間 ' + fmt(Math.max(0, Math.ceil(left / 1000)));
          if (left <= 0) { grade(true); }
        };
        tickFn();
        timerId = setInterval(tickFn, 1000);
        document.addEventListener('visibilitychange', tickFn);
      } else {
        bar.appendChild(el('p', 'jq-note', '選ぶと、すぐに答え合わせが出ます。何度でも、もう一度できます。選択肢の並びは、毎回かわります。'));
      }
    }

    function buildQuestion(q, i) {
      var box = el('div', 'jq-q');
      box.id = 'q' + (i + 1);
      box.setAttribute('aria-live', 'polite');
      var p = el('p', 'quiz-q');
      var num = el('span', 'quiz-q-num', 'Q' + (i + 1));
      var stem = el('span', 'jq-stem');
      stem.setAttribute('translate', 'no');
      stem.innerHTML = q.stem;   // 問題データはこのリポジトリに書いたもの（利用者の入力ではない）
      p.appendChild(num);
      p.appendChild(stem);
      box.appendChild(p);
      box.appendChild(el('p', 'jq-type', q.type));

      var choices = el('div', 'quiz-choices');
      var buttons = [];
      shown[i].forEach(function (orig, k) {
        var b = el('button', 'quiz-choice');
        b.type = 'button';
        b.setAttribute('translate', 'no');
        b.appendChild(el('span', 'quiz-choice-mark', String(k + 1)));
        b.appendChild(el('span', '', q.choices[orig]));
        b.addEventListener('click', function () { choose(i, k + 1, box, buttons); });
        buttons.push(b);
        choices.appendChild(b);
      });
      box.appendChild(choices);

      var fb = el('div', 'quiz-feedback');
      fb.hidden = true;
      fb.appendChild(el('p', 'quiz-result', ''));
      fb.appendChild(el('p', 'jq-exp', q.exp));
      box.appendChild(fb);
      return box;
    }

    function choose(i, n, box, buttons) {
      if (submitted) return;
      if (mode === 'test' && Date.now() >= deadline) { grade(true); return; }
      var right = correctPos[i];
      if (mode === 'practice') {
        buttons.forEach(function (b, k) {
          b.disabled = true;
          if (k + 1 === right) b.classList.add('is-correct');
        });
        if (n !== right) buttons[n - 1].classList.add('is-wrong');
        var fb = box.querySelector('.quiz-feedback');
        fb.querySelector('.quiz-result').textContent = n === right ? '正解です' : '不正解です（正解: ' + right + '）';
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
      var total = 0, rightCount = 0;
      var bySec = {};
      var secOrder = [];
      bank.forEach(function (q, i) {
        var box = document.getElementById('q' + (i + 1));
        var buttons = box.querySelectorAll('.quiz-choice');
        var right = correctPos[i];
        var n = picked[i];
        var ok = n === right;
        buttons.forEach(function (b, k) {
          b.disabled = true;
          b.classList.remove('is-picked');
          if (k + 1 === right) b.classList.add('is-correct');
        });
        if (n && !ok) buttons[n - 1].classList.add('is-wrong');
        var fb = box.querySelector('.quiz-feedback');
        fb.querySelector('.quiz-result').textContent = ok ? '正解です' : (n ? '不正解です（正解: ' + right + '）' : '答えていません（正解: ' + right + '）');
        fb.hidden = false;
        total += 1;
        if (ok) rightCount += 1;
        if (!bySec[q.sec]) { bySec[q.sec] = { r: 0, t: 0 }; secOrder.push(q.sec); }
        bySec[q.sec].t += 1;
        if (ok) bySec[q.sec].r += 1;
      });
      summary.appendChild(el('h3', '', byTimer ? '時間になりました。結果' : '結果'));
      summary.appendChild(el('p', 'jq-score', rightCount + ' / ' + total + ' 問 正解'));
      var ul = el('ul', 'jq-secs');
      secOrder.forEach(function (s) {
        ul.appendChild(el('li', '', s + '：' + bySec[s].r + ' / ' + bySec[s].t));
      });
      summary.appendChild(ul);
      summary.appendChild(el('p', 'jq-note', 'この点数は、本番の試験の得点とは関係ありません。まちがえた問題の解説を読んで、もう一度やってみましょう。'));
      summary.hidden = false;
      summary.scrollIntoView({ block: 'start' });
    }

    function setMode(m) {
      if (m === mode && board.firstChild) return;   // いま選んでいるモードを押しても、答えを消さない（やり直しは専用のボタン）
      mode = m;
      Array.prototype.forEach.call(modeBar.querySelectorAll('button[data-mode]'), function (b) {
        var on = b.getAttribute('data-mode') === m;
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.classList.toggle('is-on', on);
      });
      render();
    }

    Array.prototype.forEach.call(modeBar.querySelectorAll('button[data-mode]'), function (b) {
      b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); });
    });
    document.getElementById('jlpt-reset').addEventListener('click', function () { render(); });

    setMode('practice');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
