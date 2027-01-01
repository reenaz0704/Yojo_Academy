/* One name for each college and department, whatever spelling, capitals or short form people typed (owner, 1 Jan 2027).
   Display only: the text people typed is never changed. Names that are not clearly the same college stay separate. */
(function (root) {
  'use strict';
  var SMALL = ['of', 'and', 'the', 'for', 'a', 'at', 'in'];
  // Words that say where a college is or what kind it is, not which one it is.
  var PLACE = ['autonomous', 'college', 'visakhapatnam', 'vishakapatnam', 'vizag', 'vskp', 'vsp', 'duvvada', 'gajuwaka', 'andhra', 'pradesh', 'ap', 'india'];
  // Words that make it a different college even when the rest looks the same.
  var OTHER = ['women', 'womens', 'woman', 'girls', 'pharmacy', 'pharmaceutical', 'lara', 'management', 'university', 'deemed', 'degree', 'school', 'junior', 'polytechnic', 'medical', 'law', 'guntur', 'vadlamudi', 'hyderabad', 'deshmukhi', 'nirula'];
  function dist(a, b) {
    var p = [], i, j;
    for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) {
      var prev = p[0]; p[0] = i;
      for (j = 1; j <= b.length; j++) { var t = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
    }
    return p[b.length];
  }
  var place = function (x) { return PLACE.indexOf(x) >= 0 || (x[0] === 'c' && dist(x, 'college') <= 2); };
  function words(s) {
    var w = String(s || '').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f'’‘`´]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
    var out = [], run = '';
    // "V.I.I.T" and "v i i t" are one short form; a lone "s" is what is left of 's.
    w.forEach(function (x) { if (x.length === 1 && !(x === 's' && !run)) run += x; else { if (run) out.push(run); run = ''; if (x !== 's') out.push(x); } });
    if (run) out.push(run);
    return out.filter(function (x) { return SMALL.indexOf(x) < 0; });
  }
  function like(a, b) { // same word, allowing typing mistakes and cut-off words
    if (a === b || a === b + 's' || b === a + 's') return true;
    if (a.length >= 3 && b.length > a.length && b.indexOf(a) === 0) return true;
    return b.length >= 5 && a[0] === b[0] && dist(a, b) <= (b.length >= 9 ? 3 : b.length >= 7 ? 2 : 1);
  }
  function seed(name) {
    var short = [], full = String(name).replace(/\(([^)]*)\)/g, function (_, x) { short.push(words(x).join('')); return ' '; });
    var w = words(full).filter(function (x) { return !place(x); });
    if (w.length > 2) short.push(w.map(function (x) { return x[0]; }).join(''));
    return { name: name, w: w, short: short.filter(function (x) { return x.length >= 3; }) };
  }
  var extra = function (c, s) { return c.filter(function (x) { return !place(x) && s.short.indexOf(x) < 0 && !s.w.some(function (y) { return like(x, y); }); }); };
  var different = function (c, s) { return c.some(function (x) { return OTHER.indexOf(x) >= 0 && s.w.indexOf(x) < 0; }); };
  function same(c, s) { // clearly the same college from the name alone
    if (!c.length || different(c, s)) return false;
    c = c.filter(function (x) { return !place(x) || s.w.indexOf(x) >= 0; });
    if (c.some(function (x) { return s.short.indexOf(x) >= 0; }) && !extra(c, s).length) return true;
    var j = c.join(''), k = s.w.join('');
    if (k.length >= 15 && dist(j, k) <= Math.floor(k.length * 0.12)) return true;
    var i = 0, n = 0; // every word in order; "IT" can stand for the words it shortens
    while (i < c.length && n < s.w.length) {
      if (like(c[i], s.w[n])) { i++; n++; continue; }
      var l = c[i].length, ini = s.w.slice(n, n + l).map(function (x) { return x[0]; }).join('');
      if (l >= 2 && ini === c[i]) { i++; n += l; continue; }
      return false;
    }
    return i === c.length && n === s.w.length && s.w.length > 0;
  }
  // Roll numbers like 25L31A4659 carry the university's code for the college: L3.
  function code(roll) { var m = /^\d{2}([a-z0-9]{2})[15][a-z]/i.exec(String(roll || '').replace(/\s/g, '')); return m ? m[1].toUpperCase() : ''; }
  function near(c, s) { // a short or incomplete form; only trusted together with the roll number's college code
    return !different(c, s) && c.some(function (x) { return (s.w[0] && like(x, s.w[0])) || s.short.some(function (y) { return x[0] === y[0] && x.length >= 3 && x.length <= y.length + 1 && dist(x, y) <= 1; }); });
  }
  function tidy(s) {
    s = String(s).trim().replace(/\s+/g, ' ');
    if (s !== s.toLowerCase() && s !== s.toUpperCase()) return s;
    if (s.indexOf(' ') < 0 && s.length <= 6) return s.toUpperCase();
    return s.toLowerCase().replace(/[a-z]+(?:['’][a-z]+)?/g, function (w, i) { return i && SMALL.indexOf(w) >= 0 ? w : w[0].toUpperCase() + w.slice(1); });
  }
  /** rows: [{ college, roll }], known: official college names. Returns the name to show for each row, in order. */
  function colleges(rows, known) {
    var seeds = (known || []).map(seed), count = {}, official = {};
    seeds.forEach(function (s) { official[s.name] = true; });
    var w = rows.map(function (r) { return words(r.college); });
    var out = rows.map(function (r, i) { return w[i].length ? seeds.find(function (s) { return same(w[i], s); }) || null : undefined; });
    rows.forEach(function (r, i) { if (out[i] === null) { var k = w[i].join(' '); count[k] = (count[k] || 0) + 1; } });
    // Colleges that are not on the list: join the spellings that are clearly the same; the longest name leads.
    var mine = [];
    rows.map(function (r, i) { return i; }).filter(function (i) { return out[i] === null; })
      .sort(function (a, b) { return w[b].length - w[a].length || count[w[b].join(' ')] - count[w[a].join(' ')] || a - b; })
      .forEach(function (i) { var s = mine.find(function (x) { return same(w[i], x); }); if (!s) { s = seed(tidy(rows[i].college)); mine.push(s); } out[i] = s; });
    // A short or incomplete name joins the college whose roll-number code most clear names share.
    // Which code belongs to which college, learnt from the rows whose name is clear.
    var codes = {};
    var size = {}; out.forEach(function (s) { if (s) size[s.name] = (size[s.name] || 0) + 1; });
    rows.forEach(function (r, i) { var c = code(r.roll); if (out[i] && c) { codes[c] = codes[c] || {}; var n = out[i].name; codes[c][n] = (codes[c][n] || 0) + 1; } });
    rows.forEach(function (r, i) {
      var c = codes[code(r.roll)]; if (!out[i] || official[out[i].name] || !c) return;
      var top = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; })[0], s = seeds.concat(mine).find(function (x) { return x.name === top; });
      if (s !== out[i] && c[top] >= 2 && c[top] > size[out[i].name] && s.w.length > out[i].w.length - 1 && near(w[i], s)) out[i] = s;
    });
    return out.map(function (s) { return s ? s.name : ''; });
  }
  function dept(d, roll) {
    var t = String(d || '').trim(), k = t.toLowerCase().replace(/b\.?\s*tech|department|dept|branch/g, '').replace(/[^a-z]/g, '').replace(/^computerscience(and)?(engineering|engg?)?/, 'cse');
    var cyber = /^\d{2}[a-z0-9]{2}[15][a-z]46/i.test(String(roll || '').replace(/\s/g, ''));
    if (/cyber/.test(k) || /^(cse?)?cs$/.test(k) && (cyber || k !== 'cs') || k.length >= 9 && dist(k, 'cybersecurity') <= 3) return 'Cyber Security';
    var m = { cs: 'CSE', cse: 'CSE', it: 'IT', informationtechnology: 'IT', ece: 'ECE', electronicsandcommunicationengineering: 'ECE', eee: 'EEE', electricalandelectronicsengineering: 'EEE', mech: 'Mechanical', mechanical: 'Mechanical', mechanicalengineering: 'Mechanical', civil: 'Civil', civilengineering: 'Civil', aiml: 'AI and ML', cseaiml: 'CSE (AI and ML)', csm: 'CSE (AI and ML)', aids: 'AI and DS', csd: 'CSE (Data Science)', cseds: 'CSE (Data Science)', csedatascience: 'CSE (Data Science)' };
    return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : t ? tidy(t) : '';
  }
  function year(y) {
    var t = String(y || '').trim(), k = t.toLowerCase().replace(/b\.?\s*tech|years?|yrs?|[^a-z0-9]/g, '');
    var n = { 1: 1, '1st': 1, first: 1, i: 1, ist: 1, 2: 2, '2nd': 2, second: 2, ii: 2, iind: 2, 3: 3, '3rd': 3, third: 3, iii: 3, iiird: 3, 4: 4, '4th': 4, fourth: 4, final: 4, iv: 4, ivth: 4 };
    return Object.prototype.hasOwnProperty.call(n, k) ? ['', '1st year', '2nd year', '3rd year', '4th year'][n[k]] : t;
  }
  var api = { colleges: colleges, dept: dept, year: year, words: words };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CollegeNames = api;
})(this);
