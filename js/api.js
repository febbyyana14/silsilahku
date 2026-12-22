/**
 * api.js — Klien API & Lapisan Data GAS Scale Turbo 2
 * - POST text/plain;charset=utf-8 (tanpa preflight CORS)
 * - Cache SWR 30 dtk + sessionStorage + dedupe in-flight
 * - Batcher per tik (<=10 aksi baca) + _sesudah (tulis + baca dalam 1 eksekusi)
 * - Prefetch saat idle & saat kursor/jari mendekati menu
 */
(function (win) {
  var CFG = win.CONFIG || {};

  function debounce(fn, ms) {
    var t;
    return function () {
      var a = arguments, s = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(s, a); }, ms);
    };
  }

  function jeda(ms) {
    return new Promise(function (ok) { setTimeout(ok, ms); });
  }

  function hashData(d) {
    var s = JSON.stringify(d) || '', h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return h;
  }

  var BACA = {
    'auth.boot': 1,
    'tree.getData': 1,
    'correction.list': 1,
    'admin.list': 1,
    'admin.logs': 1
  };

  function ApiError(code, message, fields) {
    this.code = code || 'SERVER';
    this.message = message || 'Terjadi kesalahan.';
    this.fields = fields || null;
  }
  ApiError.prototype = Object.create(Error.prototype);

  var Sesi = {
    uid: 'anon',
    me: null,
    bootData: null,
    simpan: function (token, me) {
      API.token = token;
      this.me = me;
      this.uid = (me && me.id) ? me.id : 'anon';
      try {
        sessionStorage.setItem('sk_token', token);
        sessionStorage.setItem('sk_me', JSON.stringify(me));
      } catch (e) { }
    },
    simpanToken: function (token) {
      API.token = token;
      try { sessionStorage.setItem('sk_token', token); } catch (e) { }
    },
    pulihkan: function () {
      try {
        var t = sessionStorage.getItem('sk_token');
        var m = JSON.parse(sessionStorage.getItem('sk_me') || 'null');
        if (t && m) {
          API.token = t;
          this.me = m;
          this.uid = m.id || 'anon';
          return true;
        }
      } catch (e) { }
      return false;
    },
    simpanBoot: function (b) {
      this.bootData = b;
      try { sessionStorage.setItem('sk_boot_' + this.uid, JSON.stringify(b)); } catch (e) { }
    },
    bootTersimpan: function () {
      try { return JSON.parse(sessionStorage.getItem('sk_boot_' + this.uid) || 'null'); } catch (e) { return null; }
    },
    hapus: function () {
      API.token = '';
      this.me = null;
      Data.hapusSemua();
      try {
        sessionStorage.removeItem('sk_token');
        sessionStorage.removeItem('sk_me');
        sessionStorage.removeItem('sk_boot_' + this.uid);
      } catch (e) { }
      this.uid = 'anon';
    },
    berakhir: function (pesan) {
      this.hapus();
      if (typeof win.onSesiBerakhir === 'function') win.onSesiBerakhir(pesan);
    }
  };

  var Muat = {
    count: 0,
    mulai: function () {
      this.count++;
      var bar = document.getElementById('topProgress');
      if (bar) bar.classList.add('active');
    },
    selesai: function () {
      this.count = Math.max(0, this.count - 1);
      if (this.count === 0) {
        var bar = document.getElementById('topProgress');
        if (bar) bar.classList.remove('active');
      }
    }
  };

  var API = {
    token: '',
    putus: false,
    lastMs: 0,
    panggil: function (action, payload, o) {
      o = o || {};
      var self = this;
      var req = { action: action, token: this.token, payload: payload || {} };
      if (o.sesudah) req.payload._sesudah = o.sesudah;
      if (!o.diam) Muat.mulai();

      return this._kirim(req, o, 0).then(function (res) {
        if (!o.diam) Muat.selesai();
        if (res.tokenBaru) Sesi.simpanToken(res.tokenBaru);
        if (res.ms != null) self.lastMs = res.ms;
        if (!res.ok) {
          var er = res.error || {};
          if (er.code === 'AUTH_REQUIRED' && action.indexOf('auth.') !== 0) {
            Sesi.berakhir(er.message);
          }
          throw new ApiError(er.code, er.message, er.fields);
        }
        if (!BACA[action] && action !== 'batch' && action.indexOf('auth.') !== 0) {
          Data.setelahTulis(o.sesudah, res.sesudah);
        }
        return o.lengkap ? res : res.data;
      }, function (err) {
        if (!o.diam) Muat.selesai();
        throw (err instanceof ApiError) ? err : new ApiError('JARINGAN', (err && err.message) || 'Koneksi ke server gagal.');
      });
    },
    _kirim: function (req, o, coba) {
      var self = this;
      var cfg = win.CONFIG || CFG || {};
      if (!cfg.GAS_API_URL || cfg.GAS_API_URL.indexOf('GANTI_DENGAN_ID') !== -1) {
        return Promise.reject(new ApiError('CONFIG', 'URL Backend GAS belum diisi di js/config.js.'));
      }
      var ctrl = win.AbortController ? new AbortController() : null;
      var batas = setTimeout(function () { if (ctrl) ctrl.abort(); }, o.batasMs || 45000);
      var bolehUlang = !!BACA[req.action] || req.action === 'batch';

      return fetch(cfg.GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // WAJIB text/plain agar bebas CORS preflight
        body: JSON.stringify(req),
        redirect: 'follow',
        signal: ctrl ? ctrl.signal : undefined
      })
        .then(function (r) {
          clearTimeout(batas);
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        })
        .then(function (t) {
          try { return JSON.parse(t); }
          catch (e) { throw new Error('Respons server bukan JSON. Pastikan Deploy GAS berakses "Anyone".'); }
        })
        .then(function (res) {
          self.putus = false;
          if (!res.ok && res.error && res.error.code === 'SERVER_BUSY' && coba < 2) {
            return jeda(700 * (coba + 1)).then(function () { return self._kirim(req, o, coba + 1); });
          }
          return res;
        }, function (err) {
          clearTimeout(batas);
          if (bolehUlang && coba < 2) {
            return jeda(600 * (coba + 1)).then(function () { return self._kirim(req, o, coba + 1); });
          }
          self.putus = true;
          throw new ApiError('JARINGAN', (err && err.name === 'AbortError') ? 'Server tidak merespons (timeout). Coba lagi.' : 'Tidak dapat terhubung ke server.');
        });
    },
    hangatkan: function (lingkup) {
      try {
        var cfg = win.CONFIG || CFG || {};
        if (!cfg.GAS_API_URL || cfg.GAS_API_URL.indexOf('GANTI_DENGAN_ID') !== -1) return;
        var k = 'warm_' + lingkup;
        var t = Number(sessionStorage.getItem(k) || 0);
        if (Date.now() - t < 240000) return;
        sessionStorage.setItem(k, String(Date.now()));
        fetch(cfg.GAS_API_URL + '?w=' + encodeURIComponent(lingkup), { mode: 'no-cors' }).catch(function () { });
      } catch (e) { }
    }
  };

  var Data = {
    c: {},
    inflight: {},
    epoch: 0,
    dipakai: {},
    antre: null,
    SEGAR: 30000,
    kunci: function (a, p) { return a + '|' + JSON.stringify(p || {}); },
    ambil: function (a, p, o) {
      o = o || {};
      var k = this.kunci(a, p);
      var e = this.c[k];
      var segar = o.ttl == null ? this.SEGAR : o.ttl;
      this.dipakai[k] = 1;
      if (e && !o.paksa && !e.tulis) {
        if (e.basi || (Date.now() - e.t > segar)) this._jaringan(a, p, k, true);
        return Promise.resolve(e.d);
      }
      return this._jaringan(a, p, k, false);
    },
    _jaringan: function (a, p, k, latar) {
      var self = this;
      var ep = this.epoch;
      if (this.inflight[k]) return this.inflight[k];
      var pr = this._antre(a, p, latar).then(function (d) {
        delete self.inflight[k];
        if (ep !== self.epoch && latar) return d;
        var lama = self.c[k];
        var h = hashData(d);
        self.c[k] = { d: d, t: Date.now(), h: h };
        self.simpanSesi();
        if (latar && lama && lama.h !== h && self.dipakai[k] && win.Router) {
          win.Router.segarkanDiam();
        }
        return d;
      }, function (er) {
        delete self.inflight[k];
        if (latar) return null;
        throw er;
      });
      this.inflight[k] = pr;
      return pr;
    },
    _antre: function (a, p, diam) {
      var self = this;
      return new Promise(function (ok, gagal) {
        if (!self.antre) {
          self.antre = [];
          setTimeout(function () { self._kirimAntre(); }, 0);
        }
        self.antre.push({ a: a, p: p, ok: ok, gagal: gagal, diam: diam });
      });
    },
    _kirimAntre: function () {
      var q = this.antre;
      this.antre = null;
      while (q && q.length) {
        var paket = q.splice(0, 10);
        if (paket.length === 1) {
          var j = paket[0];
          API.panggil(j.a, j.p, { diam: j.diam }).then(j.ok, j.gagal);
          continue;
        }
        (function (paket) {
          API.panggil('batch', { calls: paket.map(function (item) { return { action: item.a, payload: item.p }; }) }, { diam: paket.every(function (item) { return item.diam; }) })
            .then(function (hasil) {
              paket.forEach(function (item, idx) {
                var r = hasil[idx] || {};
                if (r.tokenBaru) Sesi.simpanToken(r.tokenBaru);
                if (r.ok) item.ok(r.data);
                else item.gagal(new ApiError((r.error || {}).code, (r.error || {}).message));
              });
            }, function (er) {
              paket.forEach(function (item) { item.gagal(er); });
            });
        })(paket);
      }
    },
    setelahTulis: function (minta, hasil) {
      this.epoch++;
      var self = this;
      Object.keys(this.c).forEach(function (k) {
        self.c[k].basi = true;
        self.c[k].tulis = true;
      });
      (hasil || []).forEach(function (r, i) {
        var q = minta && minta[i];
        if (r && r.ok && q) {
          self.c[self.kunci(q[0], q[1])] = { d: r.data, t: Date.now(), h: hashData(r.data) };
        }
      });
      this.simpanSesi();
    },
    hapusSemua: function () {
      this.c = {};
      this.inflight = {};
      this.epoch++;
      try { sessionStorage.removeItem('sk_swr_' + Sesi.uid); } catch (e) { }
    },
    prefetch: function (daftar, segera) {
      var self = this;
      var run = function () {
        daftar.forEach(function (x) {
          var k = self.kunci(x[0], x[1]);
          if (!self.c[k] && !self.inflight[k]) self._jaringan(x[0], x[1] || {}, k, true);
        });
      };
      if (segera) run();
      else if (win.requestIdleCallback) win.requestIdleCallback(run, { timeout: 2000 });
      else setTimeout(run, 600);
    },
    simpanSesi: debounce(function () {
      try {
        var o = {};
        Object.keys(Data.c).slice(0, 20).forEach(function (k) { o[k] = Data.c[k]; });
        sessionStorage.setItem('sk_swr_' + Sesi.uid, JSON.stringify(o));
      } catch (e) { }
    }, 800),
    pulihkanSesi: function () {
      try {
        var o = JSON.parse(sessionStorage.getItem('sk_swr_' + Sesi.uid) || '{}');
        Object.keys(o).forEach(function (k) {
          o[k].basi = true;
          Data.c[k] = o[k];
        });
      } catch (e) { }
    }
  };

  win.API = API;
  win.Data = Data;
  win.Sesi = Sesi;
  win.Q = function (a, p, o) { return Data.ambil(a, p, o); };
  win.T = function (a, p, o) { return API.panggil(a, p, o); };
  win.debounce = debounce;
})(window);
