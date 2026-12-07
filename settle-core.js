/* settle-core.js — 모임 정산 계산 (DOM 없는 순수 로직)
 * 참석자별 다차수 정산, 다중 결제자 상계, 올림 단위, 간편 N빵
 */
(function (root) {
  'use strict';

  var DP = {};

  DP.UNITS = [1, 10, 100];
  DP.UNIT_LABEL = { 1: '정확히 (1원)', 10: '10원 올림', 100: '100원 올림' };

  /* 1,234,567 → "1,234,567" */
  DP.won = function (n) {
    var v = Math.round(Number(n) || 0);
    return v.toLocaleString('ko-KR');
  };

  /* "12,000원" / "12000" → 12000 (숫자만) */
  DP.parseAmount = function (v) {
    var digits = String(v == null ? '' : v).replace(/[^0-9]/g, '');
    if (!digits) return 0;
    var n = parseInt(digits, 10);
    return isFinite(n) ? n : 0;
  };

  DP.roundUpTo = function (value, unit) {
    var u = unit || 1;
    if (u <= 1) return Math.ceil(value);
    return Math.ceil(value / u) * u;
  };

  /* 금액을 n명에게 똑같이 나누되 unit 단위로 올림.
   * each: 1인당 청구액, charged: 청구 합계, surplus: 올림으로 더 걷히는 금액 */
  DP.splitEqual = function (amount, n, unit) {
    var amt = Math.max(0, Math.round(Number(amount) || 0));
    var cnt = Math.max(0, Math.floor(Number(n) || 0));
    if (!cnt) return { each: 0, charged: 0, surplus: 0 };
    var each = DP.roundUpTo(amt / cnt, unit);
    var charged = each * cnt;
    return { each: each, charged: charged, surplus: charged - amt };
  };

  DP.unique = function (list) {
    var seen = {}, out = [];
    (list || []).forEach(function (item) {
      var name = String(item == null ? '' : item).trim();
      if (!name || seen[name]) return;
      seen[name] = true;
      out.push(name);
    });
    return out;
  };

  /* 결제자·참석자 기준 상계: net>0 받을 사람, net<0 보낼 사람 */
  DP.buildTransfers = function (nets) {
    var debtors = [], creditors = [];
    (nets || []).forEach(function (p) {
      if (p.net < 0) debtors.push({ name: p.name, left: -p.net });
      else if (p.net > 0) creditors.push({ name: p.name, left: p.net });
    });
    debtors.sort(function (a, b) { return b.left - a.left; });
    creditors.sort(function (a, b) { return b.left - a.left; });

    var transfers = [], i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      var pay = Math.min(debtors[i].left, creditors[j].left);
      if (pay > 0) {
        transfers.push({ from: debtors[i].name, to: creditors[j].name, amount: pay });
        debtors[i].left -= pay;
        creditors[j].left -= pay;
      }
      if (debtors[i].left <= 0) i++;
      if (creditors[j].left <= 0) j++;
      if (pay <= 0) break;
    }
    var leftover = 0;
    for (; i < debtors.length; i++) leftover += debtors[i].left;

    return {
      transfers: transfers,
      leftover: leftover,
      unclaimed: creditors.reduce(function (s, c) { return s + c.left; }, 0)
    };
  };

  /* ---------------------------------------------------------------
   * computeSettlement(input) → result
   * input = {
   *   mode: 'attendance' | 'simple',
   *   title, date, unit, account: {bank, number, holder},
   *   participants: [이름...],
   *   rounds: [{ name, amount, payer, members: [이름...] }],
   *   totalAmount, headcount   // simple 모드
   * }
   * ------------------------------------------------------------- */
  DP.computeSettlement = function (input) {
    var mode = input.mode === 'simple' ? 'simple' : 'attendance';
    var unit = DP.UNITS.indexOf(Number(input.unit)) >= 0 ? Number(input.unit) : 10;
    var errors = [];
    var warnings = [];

    var result = {
      ok: false,
      mode: mode,
      title: String(input.title || '').trim() || '모임 정산',
      date: String(input.date || '').trim(),
      unit: unit,
      unitLabel: DP.UNIT_LABEL[unit],
      account: {
        bank: String((input.account && input.account.bank) || '').trim(),
        number: String((input.account && input.account.number) || '').trim(),
        holder: String((input.account && input.account.holder) || '').trim()
      },
      total: 0,
      chargedTotal: 0,
      surplus: 0,
      headcount: 0,
      perHead: 0,
      rounds: [],
      shares: [],
      nets: [],
      transfers: [],
      leftover: 0,
      errors: errors,
      warnings: warnings
    };

    if (mode === 'simple') {
      var total = DP.parseAmount(input.totalAmount);
      var head = parseInt(String(input.headcount == null ? '' : input.headcount).replace(/[^0-9]/g, ''), 10) || 0;
      if (total <= 0) errors.push('총 금액을 입력해 주세요.');
      if (head <= 0) errors.push('인원수를 입력해 주세요.');
      if (errors.length) return result;

      var sp = DP.splitEqual(total, head, unit);
      result.total = total;
      result.headcount = head;
      result.perHead = sp.each;
      result.chargedTotal = sp.charged;
      result.surplus = sp.surplus;
      result.ok = true;
      return result;
    }

    /* ---- 참석자별 정산 ---- */
    var people = DP.unique(input.participants);
    if (!people.length) errors.push('참석자를 한 명 이상 추가해 주세요.');
    var roundsIn = Array.isArray(input.rounds) ? input.rounds : [];
    if (!roundsIn.length) errors.push('차수(1차·2차…)를 한 개 이상 추가해 주세요.');

    var due = {}, paid = {}, joined = {}, paidRounds = {};
    people.forEach(function (p) { due[p] = 0; paid[p] = 0; joined[p] = []; paidRounds[p] = []; });

    var roundsOut = [];
    roundsIn.forEach(function (r, idx) {
      var label = String(r && r.name || '').trim() || ((idx + 1) + '차');
      var amount = DP.parseAmount(r && r.amount);
      var payer = String(r && r.payer || '').trim();
      var members = DP.unique(r && r.members).filter(function (m) { return people.indexOf(m) >= 0; });

      if (amount <= 0) errors.push('“' + label + '” 금액을 입력해 주세요.');
      if (!members.length) errors.push('“' + label + '” 참석자를 한 명 이상 선택해 주세요.');
      if (!payer || people.indexOf(payer) < 0) errors.push('“' + label + '” 결제한 사람을 선택해 주세요.');

      var split = DP.splitEqual(amount, members.length, unit);
      members.forEach(function (m) {
        due[m] += split.each;
        joined[m].push(label);
      });
      if (payer && people.indexOf(payer) >= 0) {
        paid[payer] += amount;
        paidRounds[payer].push(label);
      }

      roundsOut.push({
        name: label,
        amount: amount,
        payer: payer,
        payerOk: !!payer && people.indexOf(payer) >= 0,
        members: members,
        count: members.length,
        each: split.each,
        charged: split.charged,
        surplus: split.surplus
      });
    });

    if (errors.length) return result;

    var totalSpent = roundsOut.reduce(function (s, r) { return s + r.amount; }, 0);
    var chargedTotal = roundsOut.reduce(function (s, r) { return s + r.charged; }, 0);
    var surplus = chargedTotal - totalSpent;
    var nets = [];

    people.forEach(function (p) {
      if (due[p] === 0 && paid[p] === 0) return;
      nets.push({
        name: p,
        due: due[p],
        paid: paid[p],
        net: paid[p] - due[p],
        rounds: joined[p],
        paidRounds: paidRounds[p]
      });
    });

    /* 아무 데도 참석하지도, 결제하지도 않은 사람 */
    people.forEach(function (p) {
      if (due[p] === 0 && paid[p] === 0) warnings.push('“' + p + '”은(는) 어느 차수에도 들어 있지 않아 0원입니다.');
    });

    if (nets.length === 1) warnings.push('참석자가 한 명이라 정산할 금액이 없습니다.');

    var tr = DP.buildTransfers(nets);
    result.ok = true;
    result.total = totalSpent;
    result.chargedTotal = chargedTotal;
    result.surplus = surplus;
    result.headcount = nets.length;
    result.rounds = roundsOut;
    result.nets = nets;
    result.transfers = tr.transfers;
    result.leftover = tr.leftover;
    result.shares = nets.map(function (p) {
      return {
        name: p.name,
        amount: p.due,
        paid: false,
        rounds: p.rounds.slice(),
        credit: false
      };
    });

    /* 모두 같은 금액이면 1인당 금액으로 안내 */
    var amounts = nets.map(function (p) { return p.due; });
    if (amounts.length && amounts.every(function (a) { return a === amounts[0]; })) {
      result.perHead = amounts[0];
    }
    return result;
  };

  /* 정산 결과 → 카톡용 텍스트 */
  DP.buildText = function (rec) {
    var L = [];
    var unitLabel = DP.UNIT_LABEL[rec.unit] || '';
    var mark = function (isPaid) { return isPaid ? ' ✓' : ''; };
    L.push('🧾 ' + (rec.title || '모임 정산'));
    if (rec.date) L.push('📅 ' + rec.date);
    L.push('');

    if (rec.mode === 'simple') {
      L.push('총 ' + DP.won(rec.total) + '원 ÷ ' + rec.headcount + '명');
      L.push('👉 1인당 ' + DP.won(rec.perHead) + '원');
      if (rec.perHead * rec.headcount !== rec.total) {
        L.push('(' + (rec.unit === 1 ? '1원' : rec.unit + '원') + ' 올림 · 실제 ' + DP.won(rec.perHead * rec.headcount) + '원)');
      }
    } else {
      (rec.rounds || []).forEach(function (r) {
        L.push('· ' + r.name + ' ' + DP.won(r.amount) + '원 (' + r.count + '명)'
          + (r.payer ? ' · 결제 ' + r.payer : ''));
      });
      L.push('');
      L.push('총 ' + DP.won(rec.total) + '원'
        + (rec.perHead ? ' · 1인당 ' + DP.won(rec.perHead) + '원' : ''));
      L.push('');

      var paidMap = {};
      (rec.nets || []).forEach(function (p) { paidMap[p.name] = !!p.isPaid; });

      if ((rec.transfers || []).length) {
        rec.transfers.forEach(function (t) {
          L.push('▪ ' + t.from + ' → ' + t.to + ' ' + DP.won(t.amount) + '원' + mark(paidMap[t.from]));
        });
      } else {
        (rec.nets || []).forEach(function (p) {
          if (p.due > 0) L.push('▪ ' + p.name + ' ' + DP.won(p.due) + '원' + mark(p.isPaid));
        });
      }

      var targets = {};
      (rec.transfers || []).forEach(function (t) { targets[t.to] = true; });
      var targetNames = Object.keys(targets);
      if (targetNames.length === 1 && rec.account && rec.account.number) {
        L.push('');
        L.push('👉 ' + targetNames[0] + '님 계좌로 보내 주세요.');
      }
    }

    if (rec.surplus > 0) {
      L.push('');
      L.push('※ ' + unitLabel + ' 정산으로 ' + DP.won(rec.surplus) + '원 차액은 결제한 사람 몫입니다.');
    }

    var acc = rec.account || {};
    if (acc.number) {
      L.push('');
      L.push('🏦 ' + [acc.bank, acc.number].filter(Boolean).join(' '));
      if (acc.holder) L.push('예금주 ' + acc.holder);
    }
    return L.join('\n');
  };

  DP.accountLine = function (acc) {
    acc = acc || {};
    return [acc.bank, acc.number].filter(Boolean).join(' ');
  };

  root.DP = DP;
})(typeof window !== 'undefined' ? window : globalThis);
