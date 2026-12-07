/* receipt.js — 카톡용 정산표 PNG 렌더러 (1080px, canvas)
 * DP.drawReceipt(record) → HTMLCanvasElement
 */
(function (root) {
  'use strict';

  var FONT = "'Pretendard','Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic','Noto Sans CJK KR',sans-serif";
  var COL = {
    ink: '#151b27', sub: '#69738a', faint: '#98a1b4', line: '#e6e9f1',
    accent: '#3b57f0', soft: '#f2f5fc', green: '#0b8a4b', white: '#ffffff'
  };
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];

  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function wrapLines(ctx, str, maxW) {
    var text = String(str == null ? '' : str).replace(/\s+/g, ' ').trim();
    if (!text) return [''];
    var words = text.split(' ');
    var lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var test = cur ? cur + ' ' + w : w;
      if (ctx.measureText(test).width <= maxW) { cur = test; continue; }
      if (cur) { lines.push(cur); cur = ''; }
      if (ctx.measureText(w).width <= maxW) { cur = w; continue; }
      var chunk = '';
      for (var c = 0; c < w.length; c++) {
        if (ctx.measureText(chunk + w[c]).width > maxW && chunk) { lines.push(chunk); chunk = w[c]; }
        else chunk += w[c];
      }
      cur = chunk;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function formatDate(value) {
    if (!value) return '';
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
    if (!m) return String(value);
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return m[1] + '년 ' + Number(m[2]) + '월 ' + Number(m[3]) + '일 (' + WEEK[d.getDay()] + ')';
  }
  root.DP = root.DP || {};
  root.DP.formatDate = formatDate;

  function personRows(rec) {
    var transfers = rec.transfers || [];
    var rows = [];
    (rec.nets || []).forEach(function (p) {
      var sends = transfers.filter(function (t) { return t.from === p.name; });
      var received = transfers.filter(function (t) { return t.to === p.name; })
        .reduce(function (s, t) { return s + t.amount; }, 0);
      if (!sends.length && received <= 0 && !(p.net > 0)) return;
      var sendAmt = sends.reduce(function (s, t) { return s + t.amount; }, 0);
      var toLabel = '';
      if (sends.length === 1) toLabel = '→ ' + sends[0].to;
      else if (sends.length > 1) toLabel = '→ ' + sends[0].to + ' 외 ' + (sends.length - 1) + '명';
      rows.push({
        name: p.name,
        rounds: (p.rounds || []).join(' · '),
        isPaid: !!p.isPaid,
        sending: sendAmt,
        receiving: sendAmt > 0 ? 0 : (received > 0 ? received : (p.net > 0 ? p.net : 0)),
        toLabel: toLabel
      });
    });
    return rows;
  }

  function paint(ctx, rec, W, pass) {
    var PAD = 72, CW = W - PAD * 2;
    var draw = pass === 'draw';
    var y = 0;
    var unitText = rec.unit === 1 ? '1원 단위' : (rec.unit + '원 올림');

    function font(wt, size) { ctx.font = wt + ' ' + size + 'px ' + FONT; }
    function text(str, x, yy, o) {
      o = o || {};
      font(o.weight || '400', o.size || 30);
      if (draw) {
        ctx.fillStyle = o.color || COL.ink;
        ctx.textAlign = o.align || 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(str, x, yy);
      }
    }
    function fitText(str, maxW, weight, size, min) {
      var s = size;
      while (s > (min || 18)) {
        font(weight, s);
        if (ctx.measureText(str).width <= maxW) return s;
        s -= 2;
      }
      return s;
    }
    function hline(yy, color, dash) {
      if (!draw) return;
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = color || COL.line;
      ctx.lineWidth = 2;
      ctx.setLineDash(dash ? [12, 10] : []);
      ctx.moveTo(PAD, yy + 1);
      ctx.lineTo(W - PAD, yy + 1);
      ctx.stroke();
      ctx.restore();
    }
    function band(x, yy, w, h, r, fill) {
      if (!draw) return;
      ctx.save();
      roundRect(ctx, x, yy, w, h, r);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    }

    /* ---- 상단 바 ---- */
    if (draw) {
      ctx.fillStyle = COL.accent;
      ctx.fillRect(0, 0, W, 12);
    }

    y = 104;
    text('모임 정산서', W / 2, y, { size: 26, weight: '700', color: COL.faint, align: 'center' });
    y += 30;

    var titleSize = 54, lh = 70;
    var titleLines = wrapLines(ctx, (rec.title || '모임 정산'), CW - 20).slice(0, 3);
    if (titleLines.length) {
      titleLines.forEach(function (ln) {
        y += titleSize + 8;
        var s = fitText(ln, CW - 10, '700', titleSize, 34);
        text(ln, W / 2, y, { size: s, weight: '700', align: 'center' });
        y += 6;
      });
      y += lh - titleSize - 14;
    }
    y += 6;
    if (rec.date) {
      text(formatDate(rec.date), W / 2, y + 28, { size: 29, color: COL.sub, align: 'center' });
      y += 28 + 34;
    } else {
      y += 20;
    }

    hline(y);
    y += 40;

    /* ---- 간편 N빵 ---- */
    if (rec.mode === 'simple') {
      text('금액 나누기', PAD, y + 26, { size: 27, weight: '700', color: COL.sub });
      y += 26 + 26;

      text('총 금액', PAD, y + 34, { size: 32, color: COL.sub });
      text(root.DP.won(rec.total) + '원', W - PAD, y + 36, { size: 40, weight: '700', align: 'right' });
      y += 66;
      text('인원', PAD, y + 34, { size: 32, color: COL.sub });
      text(rec.headcount + '명', W - PAD, y + 36, { size: 40, weight: '700', align: 'right' });
      y += 66;

      y += 18;
      band(PAD, y, CW, 172, 28, COL.soft);
      text('1인당', PAD + 36, y + 58, { size: 28, weight: '700', color: COL.sub });
      var per = root.DP.won(rec.perHead) + '원';
      var ps = fitText(per, CW - 72, '800', 62, 36);
      text(per, PAD + 36, y + 132, { size: ps, weight: '800', color: COL.accent });
      y += 172 + 24;

      if (rec.surplus > 0) {
        var note = unitText + '으로 ' + root.DP.won(rec.surplus) + '원 차액 · 결제자 몫';
        text(note, PAD, y + 24, { size: 24, color: COL.faint });
        y += 34;
      }
    } else {
      /* ---- 차수별 내역 ---- */
      text('차수별 내역', PAD, y + 26, { size: 27, weight: '700', color: COL.sub });
      text((rec.nets || []).length + '명', W - PAD, y + 26, { size: 25, color: COL.faint, align: 'right' });
      y += 26 + 22;

      (rec.rounds || []).forEach(function (r) {
        var nameSize = fitText(r.name, CW - 260, '600', 36, 24);
        text(r.name, PAD, y + 34, { size: nameSize, weight: '600' });
        var amt = root.DP.won(r.amount) + '원';
        text(amt, W - PAD, y + 34, { size: 36, weight: '700', align: 'right' });
        var sub = '참석 ' + r.count + '명' + (r.payer ? ' · 결제 ' + r.payer : '');
        text(sub, PAD, y + 68, { size: 24, color: COL.faint });
        y += 88;
      });

      y += 4;
      hline(y, COL.line);
      y += 36;
      text('총 결제 금액', PAD, y + 32, { size: 31, color: COL.sub });
      var tot = root.DP.won(rec.total) + '원';
      var ts = fitText(tot, CW - 300, '800', 46, 30);
      text(tot, W - PAD, y + 36, { size: ts, weight: '800', color: COL.accent, align: 'right' });
      y += 76;

      hline(y);
      y += 40;

      /* ---- 개인별 정산 ---- */
      text('개인별 정산', PAD, y + 26, { size: 27, weight: '700', color: COL.sub });
      text(unitText, W - PAD, y + 26, { size: 24, color: COL.faint, align: 'right' });
      y += 26 + 26;

      var rows = personRows(rec);
      rows.forEach(function (p) {
        text(p.name, PAD, y + 34, { size: 37, weight: '600' });
        if (p.rounds) text(p.rounds, PAD, y + 66, { size: 23, color: COL.faint });

        if (p.sending > 0) {
          text(root.DP.won(p.sending) + '원', W - PAD, y + 34, { size: 38, weight: '700', align: 'right' });
          text(p.isPaid ? '입금 완료 ✓' : p.toLabel, W - PAD, y + 66, {
            size: 24, weight: p.isPaid ? '700' : '400',
            color: p.isPaid ? COL.green : COL.faint, align: 'right'
          });
        } else if (p.receiving > 0) {
          text('받을 금액 ' + root.DP.won(p.receiving) + '원', W - PAD, y + 34, {
            size: 30, weight: '700', color: COL.green, align: 'right'
          });
          text('', W - PAD, y + 66, { size: 24, color: COL.faint, align: 'right' });
        }
        y += 88;
      });

      if (rec.surplus > 0) {
        var n2 = '※ ' + unitText + ' 정산으로 생긴 ' + root.DP.won(rec.surplus) + '원 차액은 결제한 사람 몫입니다.';
        var lines = wrapLines(ctx, n2, CW);
        lines.forEach(function (ln) {
          text(ln, PAD, y + 24, { size: 23, color: COL.faint });
          y += 32;
        });
      }

      if (rec.perHead && rows.length > 1) {
        text('1인당 ' + root.DP.won(rec.perHead) + '원', PAD, y + 26, { size: 25, color: COL.faint });
        y += 34;
      }
    }

    y += 16;
    hline(y, COL.line, true);
    y += 40;

    /* ---- 입금 계좌 ---- */
    var acc = rec.account || {};
    if (acc.number || acc.bank) {
      var holderLine = acc.holder ? 176 : 142;
      band(PAD, y, CW, holderLine, 26, COL.soft);
      text('입금 계좌', PAD + 36, y + 48, { size: 25, weight: '700', color: COL.sub });
      var accStr = [acc.bank, acc.number].filter(Boolean).join('  ');
      var as = fitText(accStr, CW - 72, '700', 38, 22);
      text(accStr, PAD + 36, y + 108, { size: as, weight: '700' });
      if (acc.holder) text('예금주 ' + acc.holder, PAD + 36, y + 150, { size: 26, color: COL.sub });
      y += holderLine + 34;
    }

    /* ---- 푸터 ---- */
    text('dutch-pay · 모임 정산표', W / 2, y + 22, { size: 22, color: COL.faint, align: 'center' });
    y += 36;
    var made = rec.generatedAt || '';
    if (made) {
      text(made, W / 2, y + 20, { size: 20, color: '#b6bdcc', align: 'center' });
      y += 30;
    }

    return y + 64;
  }

  root.DP.drawReceipt = function (rec) {
    var W = 1080;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = 200;
    var ctx = canvas.getContext('2d');
    var height = Math.ceil(paint(ctx, rec, W, 'measure'));
    canvas.height = height;
    ctx = canvas.getContext('2d');
    /* 카톡은 투명 PNG를 어둡게 깔아 보여 주므로 반드시 흰 바탕을 깔아 둡니다 */
    ctx.fillStyle = COL.white;
    ctx.fillRect(0, 0, W, height);
    paint(ctx, rec, W, 'draw');
    return canvas;
  };

  /* 캔버스 → Blob(PNG) */
  root.DP.canvasToBlob = function (canvas) {
    return new Promise(function (resolve, reject) {
      if (canvas.toBlob) canvas.toBlob(function (b) { b ? resolve(b) : reject(new Error('PNG 생성 실패')); }, 'image/png');
      else reject(new Error('이 브라우저는 이미지 저장을 지원하지 않습니다.'));
    });
  };

  root.DP.receiptFileName = function (rec) {
    var safe = String(rec.title || '모임정산').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_').slice(0, 24);
    var d = String(rec.date || '').replace(/-/g, '');
    return '정산표_' + safe + (d ? '_' + d : '') + '.png';
  };
})(window);
