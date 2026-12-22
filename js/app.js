/**
 * app.js — Router Instan, Manajemen State & Halaman SilsilahKu
 * - Transisi antar menu 0ms dari cache SWR + prefetch saat hover/touch
 * - Skeleton hanya muncul jika muat > 90ms
 * - Semua operasi tulis menggunakan _sesudah agar 1 panggilan langsung memperbarui UI
 */
(function (win) {
  var CACHE_DATA = { anggota: [], pernikahan: [] };
  var HST = {}; // State filter per halaman

  function toast(msg, type) {
    var box = document.getElementById('toastContainer');
    if (!box) return;
    var el = document.createElement('div');
    el.className = 'toast ' + (type || 'ok');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, 3400);
  }

  function bukaModal(id) {
    var el = document.getElementById(id);
    if (el) el.classList.remove('hidden');
  }
  function tutupModal(id) {
    var el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  }

  // ============================================
  // ROUTER INSTAN (Pola GAS Scale Turbo 2)
  // ============================================
  var Router = {
    halaman: {},
    seq: 0,
    aktif: 'pohon',
    daftar: function (id, spec) { this.halaman[id] = spec; },
    pergi: function (route) {
      this.aktif = route || 'pohon';
      if (win.location.hash !== '#/' + this.aktif) {
        win.location.hash = '#/' + this.aktif;
      } else {
        this.renderAktif(false);
      }
    },
    renderAktif: function (isSilent) {
      var self = this;
      var hash = win.location.hash.replace(/^#\/?/, '').split('?')[0] || 'pohon';
      var spec = this.halaman[hash] || this.halaman.pohon;
      this.aktif = this.halaman[hash] ? hash : 'pohon';

      // Tandai menu aktif
      document.querySelectorAll('#sidebarNav .nav-item').forEach(function (a) {
        a.classList.toggle('active', a.getAttribute('data-route') === self.aktif);
      });
      document.getElementById('sidebar').classList.remove('open');

      var seq = ++this.seq;
      var isiEl = document.getElementById('isi');
      var skelTimer = null;

      if (!isSilent) {
        skelTimer = setTimeout(function () {
          if (self.seq === seq) isiEl.innerHTML = '<div class="skeleton-box"></div>';
        }, 90);
      }

      var ctx = {
        basi: function () { return self.seq !== seq; },
        el: document.createElement('div')
      };
      ctx.el.className = 'isi-hal';

      Promise.resolve(spec.render(ctx)).then(function () {
        clearTimeout(skelTimer);
        if (ctx.basi()) return;
        isiEl.innerHTML = '';
        isiEl.appendChild(ctx.el);
        if (spec.afterRender) spec.afterRender(ctx.el);
      }).catch(function (err) {
        clearTimeout(skelTimer);
        if (ctx.basi()) return;
        toast(err.message || 'Gagal memuat halaman.', 'err');
      });
    },
    segarkanDiam: debounce(function () {
      Router.renderAktif(true);
    }, 120),
    muatUlang: function () {
      var isiEl = document.getElementById('isi');
      if (isiEl.firstChild) isiEl.firstChild.classList.add('memuat-ulang');
      this.renderAktif(true);
    }
  };
  win.Router = Router;

  // ============================================
  // HALAMAN 1: POHON KELUARGA INTERAKTIF
  // ============================================
  Router.daftar('pohon', {
    muat: function () { return [['tree.getData', {}]]; },
    render: function (ctx) {
      return Q('tree.getData', {}).then(function (data) {
        if (ctx.basi() || !data) return;
        CACHE_DATA = data;
        var anggota = data.anggota || [];
        var cabangSet = {};
        anggota.forEach(function (a) { if (a.Cabang_Trah) cabangSet[a.Cabang_Trah] = true; });
        var cabangList = Object.keys(cabangSet).sort();
        var selCabang = HST.cabang || 'ALL';

        // Hitung statistik ringkas
        var hidup = anggota.filter(function (a) { return a.Status_Hidup !== 'Wafat'; }).length;
        var wafat = anggota.length - hidup;

        // Ulang tahun terdekat
        var now = new Date();
        var bdayList = [];
        anggota.forEach(function (a) {
          if (!a.Tanggal_Lahir || a.Status_Hidup === 'Wafat') return;
          var parts = String(a.Tanggal_Lahir).split('-');
          if (parts.length < 3) return;
          var bln = parseInt(parts[1], 10) - 1;
          var tgl = parseInt(parts[2], 10);
          var next = new Date(now.getFullYear(), bln, tgl);
          if (next < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
            next.setFullYear(now.getFullYear() + 1);
          }
          var diff = Math.round((next - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
          if (diff <= 60) bdayList.push({ a: a, diff: diff, tglStr: tgl + '/' + (bln + 1) });
        });
        bdayList.sort(function (x, y) { return x.diff - y.diff; });

        var optCabang = '<option value="ALL">Semua Cabang</option>' +
          cabangList.map(function (c) {
            return '<option value="' + escapeHtml(c) + '"' + (selCabang === c ? ' selected' : '') + '>' + escapeHtml(c) + '</option>';
          }).join('');

        ctx.el.innerHTML =
          '<div class="tree-dashboard">' +
            '<div class="tree-main-card">' +
              '<div class="tree-filter-bar no-print">' +
                '<div class="tree-title-wrap"><h2>Pohon Keluarga</h2><p>Klik kartu anggota untuk lihat profil &amp; hubungan</p></div>' +
                '<div class="tree-controls">' +
                  '<select id="filterCabangSelect">' + optCabang + '</select>' +
                  '<button type="button" id="btnResetAkar" class="btn btn-outline btn-sm">Akar Utama</button>' +
                '</div>' +
              '</div>' +
              '<div id="treeViewport" class="tree-viewport">' +
                '<div id="treeStage" class="tree-stage"></div>' +
              '</div>' +
              '<div class="tree-toolbar-bottom no-print">' +
                '<button type="button" id="btnZoomOut" class="btn btn-outline btn-sm">−</button>' +
                '<span id="zoomPctLabel" style="font-weight:700;min-width:52px;text-align:center;">100%</span>' +
                '<button type="button" id="btnZoomIn" class="btn btn-outline btn-sm">+</button>' +
                '<button type="button" id="btnCetakBagan" class="btn btn-outline btn-sm">' +
                  '<svg class="svg-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>' +
                  ' Cetak Bagan</button>' +
              '</div>' +
            '</div>' +
            '<div class="summary-col no-print">' +
              '<div class="widget-card">' +
                '<div class="widget-head">' +
                  '<svg class="svg-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/></svg>' +
                  ' Ringkasan Keluarga</div>' +
                '<div class="widget-body">' +
                  '<div class="stat-hero"><strong>' + anggota.length + '</strong><span>Total Anggota</span></div>' +
                  '<div class="gen-row"><span>Masih Hidup</span><strong>' + hidup + ' orang</strong></div>' +
                  '<div class="gen-row"><span>Wafat (Leluhur)</span><strong>' + wafat + ' orang</strong></div>' +
                  '<div class="gen-row"><span>Total Pernikahan</span><strong>' + (data.pernikahan || []).length + '</strong></div>' +
                  '<div class="gen-row"><span>Cabang Trah</span><strong>' + cabangList.length + ' cabang</strong></div>' +
                '</div>' +
              '</div>' +
              '<div class="widget-card">' +
                '<div class="widget-head gold">' +
                  '<svg class="svg-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>' +
                  ' Ulang Tahun Terdekat</div>' +
                '<div class="widget-body">' +
                  (bdayList.length ? bdayList.slice(0, 4).map(function (b) {
                    return '<div class="bday-item">' + buatAvatarHtml(b.a, 'user-avatar-sm') +
                      '<div><div style="font-weight:700;font-size:14.5px;">' + escapeHtml(b.a.Nama_Lengkap) + '</div>' +
                      '<div style="font-size:12.5px;color:#6B7264;">Tgl ' + b.tglStr + '</div></div>' +
                      '<span class="bday-badge">' + (b.diff === 0 ? 'Hari ini!' : b.diff + ' hr lagi') + '</span></div>';
                  }).join('') : '<p style="margin:0;color:#6B7264;font-size:14.5px;">Tidak ada ulang tahun dalam 60 hari ke depan.</p>') +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>';
      });
    },
    afterRender: function () {
      var stage = document.getElementById('treeStage');
      var viewport = document.getElementById('treeViewport');
      if (!stage || !viewport) return;

      TreeView.render(stage, CACHE_DATA.anggota || [], CACHE_DATA.pernikahan || [], HST.cabang || 'ALL', bukaDetailAnggota);
      TreeView.bindPanZoom(viewport, stage);

      document.getElementById('filterCabangSelect').onchange = function (e) {
        HST.cabang = e.target.value;
        TreeView.rootId = null;
        TreeView.render(stage, CACHE_DATA.anggota || [], CACHE_DATA.pernikahan || [], HST.cabang, bukaDetailAnggota);
      };
      document.getElementById('btnResetAkar').onclick = function () {
        TreeView.rootId = null;
        TreeView.x = 40; TreeView.y = 20; TreeView.scale = 1;
        TreeView.render(stage, CACHE_DATA.anggota || [], CACHE_DATA.pernikahan || [], HST.cabang || 'ALL', bukaDetailAnggota);
      };
      document.getElementById('btnZoomIn').onclick = function () {
        TreeView.scale = Math.min(1.8, TreeView.scale + 0.15);
        TreeView.applyTransform(stage);
      };
      document.getElementById('btnZoomOut').onclick = function () {
        TreeView.scale = Math.max(0.45, TreeView.scale - 0.15);
        TreeView.applyTransform(stage);
      };
      document.getElementById('btnCetakBagan').onclick = function () { win.print(); };
    }
  });

  // ============================================
  // HALAMAN 2: CEK HUBUNGAN KEKERABATAN ("SIAPA DIA?")
  // ============================================
  Router.daftar('hubungan', {
    muat: function () { return [['tree.getData', {}]]; },
    render: function (ctx) {
      return Q('tree.getData', {}).then(function (data) {
        if (ctx.basi() || !data) return;
        CACHE_DATA = data;
        var sorted = (data.anggota || []).slice().sort(function (a, b) {
          return String(a.Nama_Lengkap).localeCompare(String(b.Nama_Lengkap));
        });
        var opts = '<option value="">-- Pilih Nama Anggota --</option>' +
          sorted.map(function (a) {
            return '<option value="' + a.ID_Anggota + '">' + escapeHtml(a.Nama_Lengkap) + ' (' + escapeHtml(a.Cabang_Trah || 'Utama') + ')</option>';
          }).join('');

        ctx.el.innerHTML =
          '<div class="page-card">' +
            '<h2 style="margin-top:0;color:#36462E;">Cek Hubungan Kekerabatan ("Siapa Dia?")</h2>' +
            '<p style="color:#6B7264;">Pilih dua nama anggota keluarga untuk melacak leluhur bersama, jalur pihak ayah/ibu, dan sebutan dalam istilah Indonesia &amp; Jawa.</p>' +
            '<div class="grid-2">' +
              '<div class="field-group"><label for="kinA">Dari Sudut Pandang (Orang A)</label><select id="kinA">' + opts + '</select></div>' +
              '<div class="field-group"><label for="kinB">Siapakah (Orang B)?</label><select id="kinB">' + opts + '</select></div>' +
            '</div>' +
            '<button type="button" id="btnLacakHubungan" class="btn btn-primary">Lacak Hubungan Sekarang</button>' +
            '<div id="kinshipResultBox"></div>' +
          '</div>';
      });
    },
    afterRender: function () {
      document.getElementById('btnLacakHubungan').onclick = function () {
        var idA = document.getElementById('kinA').value;
        var idB = document.getElementById('kinB').value;
        var box = document.getElementById('kinshipResultBox');
        if (!idA || !idB) {
          toast('Pilih kedua nama anggota terlebih dahulu.', 'warn');
          return;
        }
        var res = Kinship.lacakHubungan(idA, idB, CACHE_DATA.anggota || [], CACHE_DATA.pernikahan || []);
        if (!res) return;
        box.innerHTML =
          '<div class="kinship-result">' +
            '<div style="font-size:14px;font-weight:700;color:#6B7264;">HASIL PELACAKAN (' + escapeHtml(res.sisi) + ')</div>' +
            '<div class="kinship-terms">' + escapeHtml(res.istilah) + '</div>' +
            '<p style="margin:6px 0 0;">' + escapeHtml(res.detail) + '</p>' +
            (res.lca ? '<p style="margin:8px 0 0;font-size:14.5px;"><strong>Leluhur Bersama Terdekat:</strong> ' + escapeHtml(res.lca.Nama_Lengkap) + '</p>' : '') +
            '<div class="kinship-path">' +
              res.jalur.map(function (n, idx) {
                var isLca = res.lca && n.ID_Anggota === res.lca.ID_Anggota;
                return (idx > 0 ? '<span>→</span>' : '') +
                  '<span class="path-chip' + (isLca ? ' lca' : '') + '">' + (isLca ? 'Leluhur Bersama: ' : '') + escapeHtml(n.Nama_Lengkap) + '</span>';
              }).join('') +
            '</div>' +
          '</div>';
      };
    }
  });

  // ============================================
  // HALAMAN 3: DIREKTORI ANGGOTA
  // ============================================
  Router.daftar('direktori', {
    muat: function () { return [['tree.getData', {}]]; },
    render: function (ctx) {
      return Q('tree.getData', {}).then(function (data) {
        if (ctx.basi() || !data) return;
        CACHE_DATA = data;
        ctx.el.innerHTML =
          '<div class="page-card">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">' +
              '<div><h2 style="margin:0;color:#36462E;">Direktori Keluarga</h2><p style="margin:0;color:#6B7264;">Total ' + (data.anggota || []).length + ' anggota tercatat</p></div>' +
              '<input type="search" id="dirFilterInput" placeholder="Filter nama, domisili, cabang..." style="min-height:44px;padding:8px 14px;border-radius:10px;border:1.5px solid #E5DEC9;min-width:240px;font-size:16px;">' +
            '</div>' +
            '<div id="dirGridContainer" class="dir-grid"></div>' +
          '</div>';
      });
    },
    afterRender: function () {
      var grid = document.getElementById('dirGridContainer');
      var input = document.getElementById('dirFilterInput');
      function draw(q) {
        var term = String(q || '').toLowerCase().trim();
        var filtered = (CACHE_DATA.anggota || []).filter(function (a) {
          if (!term) return true;
          return (a.Nama_Lengkap + ' ' + a.Nama_Panggilan + ' ' + a.Cabang_Trah + ' ' + a.Domisili).toLowerCase().indexOf(term) !== -1;
        });
        if (!filtered.length) {
          grid.innerHTML = '<p style="color:#6B7264;">Tidak ditemukan anggota yang cocok.</p>';
          return;
        }
        grid.innerHTML = filtered.map(function (a) {
          var badge = a.Status_Hidup === 'Wafat' ? '<span class="badge badge-muted">Wafat</span>' : '<span class="badge badge-ok">Hidup</span>';
          return '<div class="dir-card" data-open-id="' + a.ID_Anggota + '">' +
            buatAvatarHtml(a, 'node-photo') +
            '<div style="min-width:0;flex:1;">' +
              '<div style="font-weight:700;font-size:16px;">' + escapeHtml(a.Nama_Lengkap) + '</div>' +
              '<div style="font-size:13.5px;color:#6B7264;">' + escapeHtml(a.Cabang_Trah || 'Utama') + (a.Domisili ? ' • ' + escapeHtml(a.Domisili) : '') + '</div>' +
              '<div style="margin-top:6px;">' + badge + '</div>' +
            '</div></div>';
        }).join('');
      }
      draw('');
      input.oninput = function (e) { draw(e.target.value); };
      grid.onclick = function (e) {
        var card = e.target.closest('[data-open-id]');
        if (card) bukaDetailAnggota(card.getAttribute('data-open-id'));
      };
    }
  });

  // ============================================
  // HALAMAN 4: ANTREAN USULAN KOREKSI (ADMIN)
  // ============================================
  Router.daftar('koreksi', {
    muat: function () { return [['correction.list', {}], ['tree.getData', {}]]; },
    render: function (ctx) {
      return Promise.all([Q('correction.list', {}), Q('tree.getData', {})]).then(function (res) {
        if (ctx.basi()) return;
        var list = res[0] || [];
        var mapA = {};
        ((res[1] && res[1].anggota) || []).forEach(function (a) { mapA[a.ID_Anggota] = a; });

        ctx.el.innerHTML =
          '<div class="page-card">' +
            '<h2 style="margin-top:0;color:#36462E;">Antrean Usulan Koreksi Data</h2>' +
            (!list.length ? '<p style="color:#6B7264;">Belum ada usulan koreksi dari anggota keluarga.</p>' :
              '<div class="tbl-wrap"><table class="data-table"><thead><tr><th>Anggota</th><th>Pengusul</th><th>Isi Koreksi</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
              list.map(function (u) {
                var target = mapA[u.ID_Anggota];
                var cls = u.Status === 'Disetujui' ? 'badge-ok' : (u.Status === 'Ditolak' ? 'badge-bad' : 'badge-warn');
                var aksi = u.Status === 'Pending'
                  ? '<button class="btn btn-primary btn-sm" data-rev-id="' + u.ID_Usulan + '" data-rev-st="Disetujui">Setujui</button> ' +
                    '<button class="btn btn-outline btn-sm" data-rev-id="' + u.ID_Usulan + '" data-rev-st="Ditolak">Tolak</button>'
                  : '<span style="font-size:13px;color:#6B7264;">Oleh ' + escapeHtml(u.Ditinjau_Oleh || '-') + '</span>';
                return '<tr><td><strong>' + escapeHtml(target ? target.Nama_Lengkap : u.ID_Anggota) + '</strong></td>' +
                  '<td>' + escapeHtml(u.Pengusul) + '</td>' +
                  '<td>' + escapeHtml(u.Isi_Koreksi) + '</td>' +
                  '<td><span class="badge ' + cls + '">' + escapeHtml(u.Status) + '</span></td>' +
                  '<td>' + aksi + '</td></tr>';
              }).join('') + '</tbody></table></div>') +
          '</div>';
      });
    },
    afterRender: function (el) {
      el.onclick = function (e) {
        var btn = e.target.closest('[data-rev-id]');
        if (!btn) return;
        var id = btn.getAttribute('data-rev-id');
        var st = btn.getAttribute('data-rev-st');
        btn.disabled = true;
        T('correction.review', { ID_Usulan: id, Status: st }, {
          sesudah: [['correction.list', {}], ['auth.boot', {}]]
        }).then(function (r) {
          toast(r.message, 'ok');
          Router.muatUlang();
        }).catch(function (err) {
          btn.disabled = false;
          toast(err.message, 'err');
        });
      };
    }
  });

  // ============================================
  // HALAMAN 5: KELOLA DATA & ADMIN
  // ============================================
  Router.daftar('admin', {
    muat: function () { return [['tree.getData', {}]]; },
    render: function (ctx) {
      return Q('tree.getData', {}).then(function (data) {
        if (ctx.basi() || !data) return;
        CACHE_DATA = data;
        var me = Sesi.me || {};
        var anggota = data.anggota || [];
        var isSA = me.role === 'Super_Admin';

        ctx.el.innerHTML =
          '<div class="page-card">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">' +
              '<div><h2 style="margin:0;color:#36462E;">Kelola Data Silsilah</h2>' +
              '<p style="margin:0;color:#6B7264;">Peran aktif: <strong>' + escapeHtml(me.role) + '</strong>' + (me.cabang !== 'ALL' ? ' (Cabang: ' + escapeHtml(me.cabang) + ')' : '') + '</p></div>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                '<button type="button" id="btnTambahAnggota" class="btn btn-primary">+ Tambah Anggota</button>' +
                '<button type="button" id="btnTambahNikah" class="btn btn-accent">+ Tautkan Pernikahan</button>' +
              '</div>' +
            '</div>' +
            '<div class="tbl-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Nama Lengkap</th><th>Cabang</th><th>Urutan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
            anggota.map(function (a) {
              var bolehEdit = isSA || (String(a.Cabang_Trah || '').toLowerCase() === String(me.cabang || '').toLowerCase());
              return '<tr><td><code>' + escapeHtml(a.ID_Anggota) + '</code></td>' +
                '<td><strong>' + escapeHtml(a.Nama_Lengkap) + '</strong></td>' +
                '<td>' + escapeHtml(a.Cabang_Trah) + '</td>' +
                '<td>Anak ke-' + (a.Urutan_Anak || 1) + '</td>' +
                '<td>' + escapeHtml(a.Status_Hidup) + '</td>' +
                '<td>' + (bolehEdit ? '<button class="btn btn-outline btn-sm" data-edit-agt="' + a.ID_Anggota + '">Edit</button>' : '<span style="font-size:13px;color:#6B7264;">Cabang lain</span>') + '</td></tr>';
            }).join('') +
            '</tbody></table></div>' +
          '</div>';
      });
    },
    afterRender: function (el) {
      document.getElementById('btnTambahAnggota').onclick = function () { bukaFormAnggota(null); };
      document.getElementById('btnTambahNikah').onclick = function () { bukaFormPernikahan(); };
      el.onclick = function (e) {
        var btn = e.target.closest('[data-edit-agt]');
        if (btn) {
          var id = btn.getAttribute('data-edit-agt');
          var agt = (CACHE_DATA.anggota || []).find(function (x) { return x.ID_Anggota === id; });
          if (agt) bukaFormAnggota(agt);
        }
      };
    }
  });

  // ============================================
  // DETAIL PROFIL ANGGOTA & USULAN KOREKSI
  // ============================================
  function bukaDetailAnggota(id) {
    var list = CACHE_DATA.anggota || [];
    var a = list.find(function (x) { return x.ID_Anggota === id; });
    if (!a) return;

    var ayah = list.find(function (x) { return x.ID_Anggota === a.ID_Ayah; });
    var ibu = list.find(function (x) { return x.ID_Anggota === a.ID_Ibu; });
    var lahir = a.Tanggal_Lahir || (a.Tahun_Lahir_Perkiraan ? 'Perkiraan ' + a.Tahun_Lahir_Perkiraan : '-');

    var waBtn = '';
    if (a.No_WA) {
      var waNum = String(a.No_WA).replace(/^0/, '62').replace(/[^0-9]/g, '');
      waBtn = '<a class="btn btn-primary btn-sm" href="https://wa.me/' + waNum + '" target="_blank" rel="noopener">Sapa via WhatsApp</a>';
    }

    document.getElementById('profilNamaJudul').textContent = a.Nama_Lengkap;
    document.getElementById('profilBody').innerHTML =
      '<div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-bottom:16px;">' +
        buatAvatarHtml(a, 'node-photo') +
        '<div>' +
          '<h3 style="margin:0;">' + escapeHtml(a.Nama_Lengkap) + '</h3>' +
          '<div style="color:#6B7264;">' + escapeHtml(a.Nama_Panggilan || '') + ' • ' + escapeHtml(a.Cabang_Trah || 'Utama') + ' (' + escapeHtml(a.Status_Garis || 'Garis_Utama') + ')</div>' +
          '<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" id="btnFokusPohon" class="btn btn-accent btn-sm">Fokus Bagan dari Sini</button>' +
            waBtn +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="grid-2" style="background:#FAF6EE;padding:14px;border-radius:12px;margin-bottom:16px;">' +
        '<div><strong>Lahir:</strong> ' + escapeHtml(lahir) + (a.Tempat_Lahir ? ' (' + escapeHtml(a.Tempat_Lahir) + ')' : '') + '</div>' +
        '<div><strong>Urutan &amp; Status:</strong> Anak ke-' + (a.Urutan_Anak || 1) + ' (' + escapeHtml(a.Status_Anak || 'Kandung') + ')</div>' +
        '<div><strong>Ayah:</strong> ' + escapeHtml(ayah ? ayah.Nama_Lengkap : '-') + '</div>' +
        '<div><strong>Ibu:</strong> ' + escapeHtml(ibu ? ibu.Nama_Lengkap : '-') + '</div>' +
        '<div><strong>Domisili:</strong> ' + escapeHtml(a.Domisili || '-') + '</div>' +
        '<div><strong>Status Hidup:</strong> ' + escapeHtml(a.Status_Hidup || 'Hidup') + (a.Tanggal_Wafat ? ' (' + escapeHtml(a.Tanggal_Wafat) + ')' : '') + '</div>' +
      '</div>' +
      '<details style="border:1.5px solid #E5DEC9;border-radius:10px;padding:12px;">' +
        '<summary style="cursor:pointer;font-weight:700;color:#4A5D3F;">Ada salah ketik? Usulkan Koreksi Data</summary>' +
        '<form id="formKoreksiInline" style="margin-top:12px;">' +
          '<div class="field-group"><label>Nama Anda (Pengusul)</label><input type="text" id="korPengusul" required placeholder="Nama Anda..."></div>' +
          '<div class="field-group"><label>Detail Koreksi yang Diusulkan</label><textarea id="korIsi" rows="2" required placeholder="Contoh: Tahun lahir seharusnya 1960..."></textarea></div>' +
          '<button type="submit" class="btn btn-primary btn-sm">Kirim Usulan ke Admin</button>' +
        '</form>' +
      '</details>';

    bukaModal('modalProfil');

    document.getElementById('btnFokusPohon').onclick = function () {
      tutupModal('modalProfil');
      TreeView.rootId = a.ID_Anggota;
      Router.pergi('pohon');
    };
    document.getElementById('formKoreksiInline').onsubmit = function (e) {
      e.preventDefault();
      var pengusul = document.getElementById('korPengusul').value;
      var isi = document.getElementById('korIsi').value;
      T('correction.submit', { ID_Anggota: a.ID_Anggota, Pengusul: pengusul, Isi_Koreksi: isi })
        .then(function (r) {
          toast(r.message, 'ok');
          tutupModal('modalProfil');
        })
        .catch(function (err) { toast(err.message, 'err'); });
    };
  }

  // ============================================
  // FORM TAMBAH / EDIT ANGGOTA (+ KOMPRESI FOTO)
  // ============================================
  function bukaFormAnggota(agt) {
    var me = Sesi.me || {};
    var isEdit = !!agt;
    var a = agt || { Jenis_Kelamin: 'L', Status_Anak: 'Kandung', Status_Hidup: 'Hidup', Status_Garis: 'Garis_Utama', Urutan_Anak: 1, Cabang_Trah: me.cabang !== 'ALL' ? me.cabang : 'Utama' };
    var list = CACHE_DATA.anggota || [];

    function optParent(jk, selId) {
      return '<option value="">-- Tidak Ada / Belum Tercatat --</option>' +
        list.filter(function (x) { return x.ID_Anggota !== a.ID_Anggota && x.Jenis_Kelamin === jk; })
          .map(function (x) { return '<option value="' + x.ID_Anggota + '"' + (x.ID_Anggota === selId ? ' selected' : '') + '>' + escapeHtml(x.Nama_Lengkap) + '</option>'; }).join('');
    }

    document.getElementById('judulFormAnggota').textContent = isEdit ? ('Edit: ' + a.Nama_Lengkap) : 'Tambah Anggota Baru';
    var form = document.getElementById('formAnggota');
    form.innerHTML =
      '<div class="grid-2">' +
        '<div class="field-group"><label>Nama Lengkap *</label><input id="fNama" required value="' + escapeHtml(a.Nama_Lengkap || '') + '"></div>' +
        '<div class="field-group"><label>Nama Panggilan</label><input id="fPanggilan" value="' + escapeHtml(a.Nama_Panggilan || '') + '"></div>' +
        '<div class="field-group"><label>Jenis Kelamin</label><select id="fJK"><option value="L"' + (a.Jenis_Kelamin === 'L' ? ' selected' : '') + '>Laki-laki</option><option value="P"' + (a.Jenis_Kelamin === 'P' ? ' selected' : '') + '>Perempuan</option></select></div>' +
        '<div class="field-group"><label>Cabang Trah</label><input id="fCabang" value="' + escapeHtml(a.Cabang_Trah || 'Utama') + '"' + (me.role === 'Admin_Cabang' ? ' readonly' : '') + '></div>' +
        '<div class="field-group"><label>Garis Keturunan</label><select id="fGaris"><option value="Garis_Utama"' + (a.Status_Garis !== 'Menantu' ? ' selected' : '') + '>Garis Utama (Trah)</option><option value="Menantu"' + (a.Status_Garis === 'Menantu' ? ' selected' : '') + '>Menantu</option></select></div>' +
        '<div class="field-group"><label>Urutan Anak ke-</label><input type="number" id="fUrutan" min="1" value="' + (a.Urutan_Anak || 1) + '"></div>' +
        '<div class="field-group"><label>Tanggal Lahir</label><input type="date" id="fTglLahir" value="' + escapeHtml(a.Tanggal_Lahir || '') + '"></div>' +
        '<div class="field-group"><label>Tahun Lahir Perkiraan</label><input type="number" id="fThnLahir" placeholder="Misal: 1945" value="' + escapeHtml(a.Tahun_Lahir_Perkiraan || '') + '"></div>' +
        '<div class="field-group"><label>Ayah</label><select id="fAyah">' + optParent('L', a.ID_Ayah) + '</select></div>' +
        '<div class="field-group"><label>Ibu</label><select id="fIbu">' + optParent('P', a.ID_Ibu) + '</select></div>' +
        '<div class="field-group"><label>Status Anak</label><select id="fStatusAnak"><option value="Kandung"' + (a.Status_Anak === 'Kandung' ? ' selected' : '') + '>Kandung</option><option value="Angkat"' + (a.Status_Anak === 'Angkat' ? ' selected' : '') + '>Angkat</option><option value="Tiri"' + (a.Status_Anak === 'Tiri' ? ' selected' : '') + '>Tiri</option></select></div>' +
        '<div class="field-group"><label>Status Hidup</label><select id="fHidup"><option value="Hidup"' + (a.Status_Hidup !== 'Wafat' ? ' selected' : '') + '>Hidup</option><option value="Wafat"' + (a.Status_Hidup === 'Wafat' ? ' selected' : '') + '>Wafat</option></select></div>' +
        '<div class="field-group"><label>Domisili</label><input id="fDomisili" value="' + escapeHtml(a.Domisili || '') + '"></div>' +
        '<div class="field-group"><label>No. WhatsApp (Opsional)</label><input id="fWA" placeholder="08..." value="' + escapeHtml(a.No_WA || '') + '"></div>' +
      '</div>' +
      '<div class="field-group"><label>Foto Profil (Otomatis dikompres sebelum unggah)</label><input type="file" id="fFotoInput" accept="image/*"></div>' +
      '<div class="modal-footer">' +
        (isEdit ? '<button type="button" id="btnHapusAgt" class="btn btn-danger" style="margin-right:auto;">Hapus</button>' : '') +
        '<button type="button" class="btn btn-ghost" data-close-modal="modalAnggota">Batal</button>' +
        '<button type="submit" id="btnSimpanAgt" class="btn btn-primary">Simpan Data</button>' +
      '</div>';

    bukaModal('modalAnggota');

    var uploadedFoto = { ID_File_Foto: a.ID_File_Foto || '', URL_Foto: a.URL_Foto || '' };
    document.getElementById('fFotoInput').onchange = function (e) {
      var file = e.target.files[0];
      if (!file) return;
      kompresGambar(file, 480, function (b64) {
        toast('Mengunggah foto...', 'ok');
        T('photo.upload', { base64: b64, mimeType: 'image/jpeg', fileName: file.name })
          .then(function (r) {
            uploadedFoto = r;
            toast('Foto berhasil diunggah!', 'ok');
          })
          .catch(function (err) { toast(err.message, 'err'); });
      });
    };

    form.onsubmit = function (e) {
      e.preventDefault();
      var payload = {
        ID_Anggota: a.ID_Anggota || '',
        Nama_Lengkap: document.getElementById('fNama').value,
        Nama_Panggilan: document.getElementById('fPanggilan').value,
        Jenis_Kelamin: document.getElementById('fJK').value,
        Cabang_Trah: document.getElementById('fCabang').value,
        Status_Garis: document.getElementById('fGaris').value,
        Urutan_Anak: document.getElementById('fUrutan').value,
        Tanggal_Lahir: document.getElementById('fTglLahir').value,
        Tahun_Lahir_Perkiraan: document.getElementById('fThnLahir').value,
        ID_Ayah: document.getElementById('fAyah').value,
        ID_Ibu: document.getElementById('fIbu').value,
        Status_Anak: document.getElementById('fStatusAnak').value,
        Status_Hidup: document.getElementById('fHidup').value,
        Domisili: document.getElementById('fDomisili').value,
        No_WA: document.getElementById('fWA').value,
        ID_File_Foto: uploadedFoto.ID_File_Foto,
        URL_Foto: uploadedFoto.URL_Foto
      };
      var btn = document.getElementById('btnSimpanAgt');
      btn.disabled = true;
      T('member.save', payload, { sesudah: [['tree.getData', {}]] })
        .then(function (r) {
          toast(r.message, 'ok');
          tutupModal('modalAnggota');
          Router.muatUlang();
        })
        .catch(function (err) {
          btn.disabled = false;
          toast(err.message, 'err');
        });
    };

    if (isEdit) {
      document.getElementById('btnHapusAgt').onclick = function () {
        if (!win.confirm('Yakin ingin menghapus data ' + a.Nama_Lengkap + '?')) return;
        T('member.delete', { id: a.ID_Anggota }, { sesudah: [['tree.getData', {}]] })
          .then(function (r) {
            toast(r.message, 'ok');
            tutupModal('modalAnggota');
            Router.muatUlang();
          })
          .catch(function (err) { toast(err.message, 'err'); });
      };
    }
  }

  function bukaFormPernikahan() {
    var list = CACHE_DATA.anggota || [];
    var optL = list.filter(function (x) { return x.Jenis_Kelamin === 'L'; }).map(function (x) { return '<option value="' + x.ID_Anggota + '">' + escapeHtml(x.Nama_Lengkap) + '</option>'; }).join('');
    var optP = list.filter(function (x) { return x.Jenis_Kelamin === 'P'; }).map(function (x) { return '<option value="' + x.ID_Anggota + '">' + escapeHtml(x.Nama_Lengkap) + '</option>'; }).join('');

    document.getElementById('judulFormAnggota').textContent = 'Tautkan Pernikahan';
    var form = document.getElementById('formAnggota');
    form.innerHTML =
      '<div class="field-group"><label>Suami</label><select id="nSuami">' + optL + '</select></div>' +
      '<div class="field-group"><label>Istri</label><select id="nIstri">' + optP + '</select></div>' +
      '<div class="field-group"><label>Tanggal Pernikahan</label><input type="date" id="nTgl"></div>' +
      '<div class="modal-footer">' +
        '<button type="button" class="btn btn-ghost" data-close-modal="modalAnggota">Batal</button>' +
        '<button type="submit" class="btn btn-primary">Simpan Pernikahan</button>' +
      '</div>';
    bukaModal('modalAnggota');
    form.onsubmit = function (e) {
      e.preventDefault();
      T('marriage.save', {
        ID_Suami: document.getElementById('nSuami').value,
        ID_Istri: document.getElementById('nIstri').value,
        Tanggal_Nikah: document.getElementById('nTgl').value
      }, { sesudah: [['tree.getData', {}]] })
        .then(function (r) {
          toast(r.message, 'ok');
          tutupModal('modalAnggota');
          Router.muatUlang();
        })
        .catch(function (err) { toast(err.message, 'err'); });
    };
  }

  function kompresGambar(file, maxW, cb) {
    var reader = new FileReader();
    reader.onload = function (ev) {
      var img = new Image();
      img.onload = function () {
        var canvas = document.createElement('canvas');
        var ratio = Math.min(1, maxW / img.width);
        canvas.width = img.width * ratio;
        canvas.height = img.height * ratio;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        var dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        cb(dataUrl.split(',')[1]);
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  // ============================================
  // SHELL, AUTH & INISIALISASI
  // ============================================
  function terapkanBoot(boot) {
    Sesi.simpanBoot(boot);
    var me = boot.me || Sesi.me || { role: 'Keluarga', nama: 'Anggota Keluarga' };
    Sesi.me = me;
    var isAdmin = me.role === 'Super_Admin' || me.role === 'Admin_Cabang';

    document.getElementById('userRoleLabel').textContent = me.nama + (isAdmin ? ' (' + me.role + ')' : '');
    document.getElementById('userAvatarInitial').textContent = (me.nama || 'K')[0].toUpperCase();
    document.getElementById('btnModeAdmin').classList.toggle('hidden', isAdmin);

    document.querySelectorAll('.admin-only').forEach(function (el) {
      el.classList.toggle('hidden', !isAdmin);
    });
    var badge = document.getElementById('navBadgeKoreksi');
    if (badge) {
      badge.textContent = boot.pendingCount || 0;
      badge.classList.toggle('hidden', !boot.pendingCount);
    }
  }

  function masukKeAplikasi() {
    document.getElementById('gateScreen').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    Router.renderAktif(false);
    // Prefetch idle agar klik menu berikutnya instan
    Data.prefetch([['tree.getData', {}]]);
  }

  win.onSesiBerakhir = function (pesan) {
    document.getElementById('appShell').classList.add('hidden');
    document.getElementById('gateScreen').classList.remove('hidden');
    if (pesan) toast(pesan, 'warn');
  };

  document.addEventListener('DOMContentLoaded', function () {
    API.hangatkan('boot');

    // Tutup modal
    document.addEventListener('click', function (e) {
      var closeId = e.target.getAttribute('data-close-modal');
      if (closeId) tutupModal(closeId);
    });

    // Toggle password kode keluarga
    document.getElementById('toggleKodeBtn').onclick = function () {
      var inp = document.getElementById('inputKodeKeluarga');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    };

    // Submit Kode Keluarga (1 panggilan: verify + boot + tree.getData)
    document.getElementById('gateForm').onsubmit = function (e) {
      e.preventDefault();
      var kode = document.getElementById('inputKodeKeluarga').value;
      var errEl = document.getElementById('gateError');
      errEl.textContent = '';
      var btn = document.getElementById('btnMasukKeluarga');
      btn.disabled = true;

      T('auth.verifyFamilyCode', { kode: kode }, {
        lengkap: true,
        sesudah: [['auth.boot', {}], ['tree.getData', {}]]
      }).then(function (res) {
        btn.disabled = false;
        Sesi.simpan(res.data.token, res.data.me);
        if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) {
          terapkanBoot(res.sesudah[0].data);
        }
        if (res.sesudah && res.sesudah[1] && res.sesudah[1].ok) {
          Data.c[Data.kunci('tree.getData', {})] = { d: res.sesudah[1].data, t: Date.now(), h: 1 };
        }
        masukKeAplikasi();
      }).catch(function (err) {
        btn.disabled = false;
        errEl.textContent = err.message;
      });
    };

    // Login Admin
    document.getElementById('btnBukaLoginAdminGate').onclick = function () { bukaModal('modalAdminLogin'); };
    document.getElementById('btnModeAdmin').onclick = function () { bukaModal('modalAdminLogin'); };
    document.getElementById('formAdminLogin').onsubmit = function (e) {
      e.preventDefault();
      var errEl = document.getElementById('adminLoginError');
      errEl.textContent = '';
      T('auth.loginAdmin', {
        idAdmin: document.getElementById('inputIdAdmin').value,
        pin: document.getElementById('inputPinAdmin').value
      }, {
        lengkap: true,
        sesudah: [['auth.boot', {}], ['tree.getData', {}]]
      }).then(function (res) {
        Sesi.simpan(res.data.token, res.data.me);
        if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) terapkanBoot(res.sesudah[0].data);
        if (res.sesudah && res.sesudah[1] && res.sesudah[1].ok) {
          Data.c[Data.kunci('tree.getData', {})] = { d: res.sesudah[1].data, t: Date.now(), h: 1 };
        }
        tutupModal('modalAdminLogin');
        toast('Berhasil masuk sebagai ' + res.data.me.role, 'ok');
        masukKeAplikasi();
      }).catch(function (err) { errEl.textContent = err.message; });
    };

    // Navigasi & Prefetch niat
    win.addEventListener('hashchange', function () { Router.renderAktif(false); });
    ['mouseover', 'touchstart'].forEach(function (ev) {
      document.getElementById('sidebarNav').addEventListener(ev, function (e) {
        var a = e.target.closest('a[data-route]');
        if (!a) return;
        var r = a.getAttribute('data-route');
        var spec = Router.halaman[r];
        if (spec && spec.muat) Data.prefetch(spec.muat(), true);
      }, { passive: true });
    });

    // Global search cepat
    var searchInp = document.getElementById('globalSearchInput');
    var searchDrop = document.getElementById('globalSearchDropdown');
    searchInp.oninput = function () {
      var q = searchInp.value.toLowerCase().trim();
      if (!q) { searchDrop.classList.add('hidden'); return; }
      var hits = (CACHE_DATA.anggota || []).filter(function (a) {
        return (a.Nama_Lengkap + ' ' + a.Nama_Panggilan).toLowerCase().indexOf(q) !== -1;
      }).slice(0, 8);
      if (!hits.length) { searchDrop.classList.add('hidden'); return; }
      searchDrop.innerHTML = hits.map(function (a) {
        return '<div class="search-hit" data-hit-id="' + a.ID_Anggota + '"><strong>' + escapeHtml(a.Nama_Lengkap) + '</strong> <span style="color:#6B7264;font-size:13px;">(' + escapeHtml(a.Cabang_Trah) + ')</span></div>';
      }).join('');
      searchDrop.classList.remove('hidden');
    };
    searchDrop.onclick = function (e) {
      var hit = e.target.closest('[data-hit-id]');
      if (hit) {
        searchDrop.classList.add('hidden');
        searchInp.value = '';
        bukaDetailAnggota(hit.getAttribute('data-hit-id'));
      }
    };

    // Tombol Segarkan, Menu Mobile, Keluar
    document.getElementById('btnSegarkanData').onclick = function () {
      Q('tree.getData', { _fresh: true }, { paksa: true }).then(function () {
        toast('Data terbaru berhasil dimuat.', 'ok');
        Router.muatUlang();
      });
    };
    document.getElementById('btnMenuMobile').onclick = function () {
      document.getElementById('sidebar').classList.toggle('open');
    };
    document.getElementById('btnKeluar').onclick = function () {
      Sesi.hapus();
      win.onSesiBerakhir('Anda telah keluar.');
    };

    // F5 tanpa menunggu: pulihkan sesi & boot tersimpan
    if (Sesi.pulihkan()) {
      var bootLama = Sesi.bootTersimpan();
      if (bootLama) {
        terapkanBoot(bootLama);
        Data.pulihkanSesi();
        masukKeAplikasi();
        API.panggil('auth.boot', {}, { diam: true }).then(terapkanBoot).catch(function () { });
      }
    }
  });
})(window);
