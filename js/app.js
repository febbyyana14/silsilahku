/**
 * app.js — Router Instan, Manajemen State & Halaman SilsilahKu
 * - Transisi antar menu 0ms dari cache SWR + prefetch saat hover/touch
 * - Skeleton hanya muncul jika muat > 90ms
 * - Semua operasi tulis menggunakan _sesudah agar 1 panggilan langsung memperbarui UI
 */
(function (win) {
  var CACHE_DATA = { anggota: [], pernikahan: [] };
  var HST = { panelCollapsed: false, koreksiTab: 'Pending', adminTab: 'anggota', setTab: 'identitas' };

  function formatPeran(role) {
    if (role === 'Super_Admin') return 'Super Admin';
    if (role === 'Admin_Cabang') return 'Admin Cabang';
    return 'Mode Preview';
  }

  function terapkanBranding(settings) {
    if (!settings) return;
    var nama = settings.SITE_NAME || 'SilsilahKu';
    var tag = settings.SITE_TAGLINE || 'Arsip Silsilah Keluarga';
    var logoUrl = settings.SITE_LOGO_URL || '';

    var titleEl = document.getElementById('brandTitle');
    var tagEl = document.getElementById('brandTagline');
    var logoBox = document.getElementById('brandLogoBox');
    if (titleEl) titleEl.textContent = nama;
    if (tagEl) tagEl.textContent = tag;
    document.title = nama + ' — ' + tag;

    if (logoBox) {
      if (logoUrl) {
        logoBox.innerHTML = '<img src="' + escapeHtml(logoUrl) + '" alt="Logo" style="width:36px;height:36px;border-radius:8px;object-fit:cover;border:1px solid rgba(255,255,255,0.2);">';
      } else {
        logoBox.innerHTML = '<svg viewBox="0 0 40 40" width="36" height="36" fill="none"><path d="M20 34V17M20 24c-4-2.5-7-6-6-10M20 20c4-2.5 7-6 6-10" stroke="#C99E4E" stroke-width="2" stroke-linecap="round"/><circle cx="14" cy="12" r="2.8" fill="#C99E4E"/><circle cx="26" cy="10" r="2.8" fill="#C99E4E"/><circle cx="20" cy="8" r="3.2" fill="#F7F5F0"/></svg>';
      }
    }
  }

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

      document.querySelectorAll('#sidebarNav .nav-item').forEach(function (a) {
        a.classList.toggle('active', a.getAttribute('data-route') === self.aktif);
      });
      document.getElementById('sidebar').classList.remove('open');
      document.getElementById('sidebarBackdrop').classList.add('hidden');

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

  function perbaruiStatusSidebar(anggota) {
    var el = document.getElementById('sidebarSyncText');
    if (el) el.textContent = 'Tersinkron • ' + (anggota ? anggota.length : 0) + ' anggota';
  }

  // ============================================
  // HALAMAN 1: POHON KELUARGA INTERAKTIF
  // ============================================
  Router.daftar('pohon', {
    muat: function () { return [['tree.getData', {}]]; },
    render: function (ctx) {
      return Q('tree.getData', {}).then(function (data) {
        if (ctx.basi() || !data) return;
        CACHE_DATA = data;
        terapkanBranding(data.settings);
        var anggota = data.anggota || [];
        perbaruiStatusSidebar(anggota);

        var mapA = {};
        var cabangSet = {};
        anggota.forEach(function (a) {
          mapA[a.ID_Anggota] = a;
          if (a.Cabang_Trah) cabangSet[a.Cabang_Trah] = true;
        });
        var cabangList = Object.keys(cabangSet).sort();
        var selCabang = HST.cabang || 'ALL';

        var hidup = anggota.filter(function (a) { return a.Status_Hidup !== 'Wafat'; }).length;
        var wafat = anggota.length - hidup;
        var pernikahanValid = (data.pernikahan || []).filter(function (n) {
          return mapA[n.ID_Suami] && mapA[n.ID_Istri];
        }).length;

        // Hitung rincian per generasi
        var genMap = {};
        function getGen(id, depth) {
          if (genMap[id]) return genMap[id];
          if (depth > 15) return 1;
          var node = mapA[id];
          if (!node) return 1;
          var gA = (node.ID_Ayah && mapA[node.ID_Ayah]) ? getGen(node.ID_Ayah, depth + 1) : 0;
          var gI = (node.ID_Ibu && mapA[node.ID_Ibu]) ? getGen(node.ID_Ibu, depth + 1) : 0;
          var g = (gA || gI) ? (Math.max(gA, gI) + 1) : 1;
          genMap[id] = g;
          return g;
        }
        anggota.forEach(function (a) { getGen(a.ID_Anggota, 0); });
        // Samakan generasi menantu yang tidak punya orang tua tercatat dengan pasangannya
        (data.pernikahan || []).forEach(function (n) {
          var s = mapA[n.ID_Suami], i = mapA[n.ID_Istri];
          if (s && i) {
            if (s.Status_Garis === 'Menantu' && !s.ID_Ayah && !s.ID_Ibu) genMap[s.ID_Anggota] = genMap[i.ID_Anggota] || 1;
            if (i.Status_Garis === 'Menantu' && !i.ID_Ayah && !i.ID_Ibu) genMap[i.ID_Anggota] = genMap[s.ID_Anggota] || 1;
          }
        });
        var genCounts = {};
        anggota.forEach(function (a) {
          var g = genMap[a.ID_Anggota] || 1;
          genCounts[g] = (genCounts[g] || 0) + 1;
        });
        var romawi = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
        var genRowsHtml = Object.keys(genCounts).sort(function (a, b) { return Number(a) - Number(b); }).map(function (g) {
          var lbl = romawi[Number(g)] || g;
          return '<div class="gen-row"><span>Generasi ' + lbl + '</span><strong>' + genCounts[g] + ' orang</strong></div>';
        }).join('');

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

        var isAdminNow = Sesi.me && (Sesi.me.role === 'Super_Admin' || Sesi.me.role === 'Admin_Cabang');
        var subPohon = isAdminNow
          ? 'Klik kartu anggota untuk <strong>+ Tambah Pasangan</strong>, <strong>+ Tambah Anak</strong>, atau edit data'
          : 'Geser kanvas atau klik kartu untuk melihat profil anggota';

        ctx.el.innerHTML =
          '<div id="treeDashWrap" class="tree-dashboard' + (HST.panelCollapsed ? ' panel-collapsed' : '') + '">' +
            '<div class="tree-main-card">' +
              '<div class="tree-filter-bar no-print">' +
                '<div class="tree-title-wrap"><h2>Pohon Keluarga</h2><p>' + subPohon + '</p></div>' +
                '<div class="tree-controls">' +
                  '<select id="filterCabangSelect" aria-label="Filter cabang trah">' + optCabang + '</select>' +
                  '<button type="button" id="btnResetAkar" class="btn btn-outline btn-sm">Akar Utama</button>' +
                  '<button type="button" id="btnTogglePanel" class="btn btn-outline btn-sm">' + (HST.panelCollapsed ? 'Tampilkan Ringkasan' : 'Sembunyikan Panel') + '</button>' +
                '</div>' +
              '</div>' +
              '<div id="treeViewport" class="tree-viewport">' +
                '<div id="treeStage" class="tree-stage"></div>' +
                '<div class="tree-toolbar-bottom no-print">' +
                  '<button type="button" id="btnZoomOut" class="pill-btn" aria-label="Perkecil">−</button>' +
                  '<span id="zoomPctLabel" style="font-weight:700;min-width:46px;text-align:center;font-size:13.5px;">100%</span>' +
                  '<button type="button" id="btnZoomIn" class="pill-btn" aria-label="Perbesar">+</button>' +
                  '<span class="pill-sep"></span>' +
                  '<button type="button" id="btnPusatkan" class="pill-btn">Pusatkan</button>' +
                  '<span class="pill-sep"></span>' +
                  '<button type="button" id="btnCetakBagan" class="pill-btn">' +
                    '<svg class="svg-ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>' +
                    ' Cetak Bagan</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="summary-col no-print">' +
              '<div class="widget-card">' +
                '<div class="widget-head">' +
                  '<svg class="svg-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/></svg>' +
                  '<span>Ringkasan Keluarga</span>' +
                '</div>' +
                '<div class="widget-body">' +
                  '<div class="stat-hero"><strong>' + anggota.length + '</strong><span>Total Anggota</span></div>' +
                  '<div class="gen-row"><span>Masih Hidup</span><strong>' + hidup + ' orang</strong></div>' +
                  '<div class="gen-row"><span>Wafat (Leluhur)</span><strong>' + wafat + ' orang</strong></div>' +
                  '<div class="gen-row"><span>Pernikahan Tercatat</span><strong>' + pernikahanValid + '</strong></div>' +
                  '<div class="gen-row"><span>Cabang Trah</span><strong>' + cabangList.length + ' cabang</strong></div>' +
                  (genRowsHtml ? '<div style="margin-top:10px;padding-top:8px;border-top:1px solid #E6E0D3;"><div style="font-size:12.5px;font-weight:700;color:#5F685D;margin-bottom:4px;">SEBARAN GENERASI</div>' + genRowsHtml + '</div>' : '') +
                '</div>' +
              '</div>' +
              '<div class="widget-card">' +
                '<div class="widget-head gold">' +
                  '<svg class="svg-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#2A2112" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>' +
                  '<span>Ulang Tahun Terdekat</span>' +
                '</div>' +
                '<div class="widget-body">' +
                  (bdayList.length ? bdayList.slice(0, 4).map(function (b) {
                    return '<div class="bday-item">' + buatAvatarHtml(b.a, 'user-avatar-sm') +
                      '<div><div style="font-weight:700;font-size:14.5px;">' + escapeHtml(b.a.Nama_Lengkap) + '</div>' +
                      '<div style="font-size:12.5px;color:#5F685D;">Tgl ' + b.tglStr + '</div></div>' +
                      '<span class="bday-badge">' + (b.diff === 0 ? 'Hari ini' : b.diff + ' hr lagi') + '</span></div>';
                  }).join('') : '<p style="margin:0;color:#5F685D;font-size:14.5px;">Tidak ada ulang tahun dalam 60 hari ke depan.</p>') +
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
        TreeView.render(stage, CACHE_DATA.anggota || [], CACHE_DATA.pernikahan || [], HST.cabang || 'ALL', bukaDetailAnggota);
        TreeView.fitCenter(viewport, stage);
      };
      document.getElementById('btnPusatkan').onclick = function () {
        TreeView.fitCenter(viewport, stage);
      };
      document.getElementById('btnTogglePanel').onclick = function () {
        HST.panelCollapsed = !HST.panelCollapsed;
        var wrap = document.getElementById('treeDashWrap');
        wrap.classList.toggle('panel-collapsed', HST.panelCollapsed);
        this.textContent = HST.panelCollapsed ? 'Tampilkan Ringkasan' : 'Sembunyikan Panel';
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
  // HALAMAN 2: CEK HUBUNGAN KELUARGA (SEARCHABLE COMBOBOX)
  // ============================================
  function pasangCombobox(inputId, hiddenId, listId, anggota) {
    var inp = document.getElementById(inputId);
    var hid = document.getElementById(hiddenId);
    var list = document.getElementById(listId);
    if (!inp || !hid || !list) return;

    function renderList(q) {
      var term = String(q || '').toLowerCase().trim();
      var hits = anggota.filter(function (a) {
        return !term || (a.Nama_Lengkap + ' ' + a.Nama_Panggilan + ' ' + a.Cabang_Trah).toLowerCase().indexOf(term) !== -1;
      }).slice(0, 25);

      if (!hits.length) {
        list.innerHTML = '<div class="combo-item" style="color:#5F685D;cursor:default;">Tidak ada nama yang cocok</div>';
      } else {
        list.innerHTML = hits.map(function (a) {
          return '<div class="combo-item" data-id="' + a.ID_Anggota + '" data-nama="' + escapeHtml(a.Nama_Lengkap) + '">' +
            '<strong>' + escapeHtml(a.Nama_Lengkap) + '</strong>' +
            '<span style="color:#5F685D;font-size:13px;"> • ' + escapeHtml(a.Cabang_Trah || 'Utama') + '</span>' +
          '</div>';
        }).join('');
      }
      list.classList.remove('hidden');
    }

    inp.onfocus = function () { renderList(inp.value); };
    inp.oninput = function () { hid.value = ''; renderList(inp.value); };
    list.onclick = function (e) {
      var item = e.target.closest('[data-id]');
      if (!item) return;
      hid.value = item.getAttribute('data-id');
      inp.value = item.getAttribute('data-nama');
      list.classList.add('hidden');
    };
    document.addEventListener('click', function (e) {
      if (!e.target.closest('#' + inputId) && !e.target.closest('#' + listId)) {
        list.classList.add('hidden');
      }
    });
  }

  Router.daftar('hubungan', {
    muat: function () { return [['tree.getData', {}]]; },
    render: function (ctx) {
      return Q('tree.getData', {}).then(function (data) {
        if (ctx.basi() || !data) return;
        CACHE_DATA = data;

        ctx.el.innerHTML =
          '<div class="page-header">' +
            '<div><h2>Cek Hubungan Keluarga</h2>' +
            '<p>Siapa Dia? — Pilih dua anggota untuk melacak leluhur bersama dan sapaannya (Indonesia &amp; Jawa).</p></div>' +
          '</div>' +
          '<div class="page-card">' +
            '<div class="kinship-grid">' +
              '<div class="field-group combo-wrap">' +
                '<label for="kinAInput">Dari Sudut Pandang (Orang A)</label>' +
                '<input type="search" id="kinAInput" placeholder="Ketik nama anggota pertama..." autocomplete="off">' +
                '<input type="hidden" id="kinAId">' +
                '<div id="kinAList" class="combo-list hidden"></div>' +
              '</div>' +
              '<button type="button" id="btnSwapKin" class="btn-swap" title="Tukar posisi Orang A dan Orang B" aria-label="Tukar posisi">' +
                '<svg class="svg-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3l4 4-4 4"/><path d="M20 7H4"/><path d="M8 21l-4-4 4-4"/><path d="M4 17h16"/></svg>' +
              '</button>' +
              '<div class="field-group combo-wrap">' +
                '<label for="kinBInput">Siapakah (Orang B)?</label>' +
                '<input type="search" id="kinBInput" placeholder="Ketik nama anggota kedua..." autocomplete="off">' +
                '<input type="hidden" id="kinBId">' +
                '<div id="kinBList" class="combo-list hidden"></div>' +
              '</div>' +
            '</div>' +
            '<div style="display:flex;justify-content:flex-end;">' +
              '<button type="button" id="btnLacakHubungan" class="btn btn-primary">Lacak Hubungan Sekarang</button>' +
            '</div>' +
            '<div id="kinshipResultBox">' +
              '<div class="empty-state">' +
                '<div class="empty-flow">' +
                  '<span class="flow-node">Orang A</span>' +
                  '<span>—</span>' +
                  '<span class="flow-node mid">Leluhur Bersama</span>' +
                  '<span>—</span>' +
                  '<span class="flow-node">Orang B</span>' +
                '</div>' +
                '<p style="margin:0;color:#5F685D;font-size:15px;">Ketik dan pilih dua nama kerabat di atas, lalu tekan <strong>Lacak Hubungan Sekarang</strong> untuk melihat jalur silsilah serta sebutan kekerabatannya.</p>' +
              '</div>' +
            '</div>' +
          '</div>';
      });
    },
    afterRender: function () {
      var sorted = (CACHE_DATA.anggota || []).slice().sort(function (a, b) {
        return String(a.Nama_Lengkap).localeCompare(String(b.Nama_Lengkap));
      });
      pasangCombobox('kinAInput', 'kinAId', 'kinAList', sorted);
      pasangCombobox('kinBInput', 'kinBId', 'kinBList', sorted);

      document.getElementById('btnSwapKin').onclick = function () {
        var aIn = document.getElementById('kinAInput');
        var aId = document.getElementById('kinAId');
        var bIn = document.getElementById('kinBInput');
        var bId = document.getElementById('kinBId');
        var tmpV = aIn.value, tmpId = aId.value;
        aIn.value = bIn.value; aId.value = bId.value;
        bIn.value = tmpV; bId.value = tmpId;
      };

      document.getElementById('btnLacakHubungan').onclick = function () {
        var idA = document.getElementById('kinAId').value;
        var idB = document.getElementById('kinBId').value;
        var box = document.getElementById('kinshipResultBox');
        if (!idA || !idB) {
          toast('Pilih kedua nama anggota dari daftar terlebih dahulu.', 'warn');
          return;
        }
        var res = Kinship.lacakHubungan(idA, idB, CACHE_DATA.anggota || [], CACHE_DATA.pernikahan || []);
        if (!res) return;
        box.innerHTML =
          '<div class="kinship-result">' +
            '<div style="font-size:13px;font-weight:700;color:#5F685D;letter-spacing:0.04em;">HASIL PELACAKAN (' + escapeHtml(res.sisi.toUpperCase()) + ')</div>' +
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
  // HALAMAN 3: DIREKTORI ANGGOTA (LANGSUNG DI LATAR KREM)
  // ============================================
  Router.daftar('direktori', {
    muat: function () { return [['tree.getData', {}]]; },
    render: function (ctx) {
      return Q('tree.getData', {}).then(function (data) {
        if (ctx.basi() || !data) return;
        CACHE_DATA = data;
        terapkanBranding(data.settings);
        var anggota = data.anggota || [];
        var cabSet = {};
        anggota.forEach(function (a) { if (a.Cabang_Trah) cabSet[a.Cabang_Trah] = true; });
        var cabOpts = '<option value="ALL">Semua Cabang</option>' +
          Object.keys(cabSet).sort().map(function (c) {
            return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
          }).join('');

        ctx.el.innerHTML =
          '<div class="page-header">' +
            '<div><h2>Direktori Keluarga</h2><p>' + anggota.length + ' anggota keluarga tercatat</p></div>' +
          '</div>' +
          '<div class="dir-toolbar">' +
            '<input type="search" id="dirFilterInput" placeholder="Cari nama, panggilan, atau domisili...">' +
            '<select id="dirFilterCabang" aria-label="Filter Cabang">' + cabOpts + '</select>' +
            '<select id="dirFilterStatus" aria-label="Filter Status">' +
              '<option value="ALL">Semua Status</option>' +
              '<option value="Hidup">Masih Hidup</option>' +
              '<option value="Wafat">Wafat</option>' +
            '</select>' +
            '<select id="dirSortBy" aria-label="Urutkan">' +
              '<option value="nama">Urut: Nama A–Z</option>' +
              '<option value="urutan">Urut: Anak ke-</option>' +
              '<option value="tahun">Urut: Tahun Lahir</option>' +
            '</select>' +
          '</div>' +
          '<div id="dirGridContainer" class="dir-grid"></div>';
      });
    },
    afterRender: function () {
      var grid = document.getElementById('dirGridContainer');
      var inp = document.getElementById('dirFilterInput');
      var selCab = document.getElementById('dirFilterCabang');
      var selSt = document.getElementById('dirFilterStatus');
      var selSort = document.getElementById('dirSortBy');

      function draw() {
        var term = String(inp.value || '').toLowerCase().trim();
        var cab = selCab.value;
        var st = selSt.value;
        var sortBy = selSort.value;

        var filtered = (CACHE_DATA.anggota || []).filter(function (a) {
          if (cab !== 'ALL' && a.Cabang_Trah !== cab) return false;
          if (st !== 'ALL' && (a.Status_Hidup || 'Hidup') !== st) return false;
          if (!term) return true;
          return (a.Nama_Lengkap + ' ' + a.Nama_Panggilan + ' ' + a.Domisili).toLowerCase().indexOf(term) !== -1;
        });

        filtered.sort(function (a, b) {
          if (sortBy === 'urutan') return (Number(a.Urutan_Anak) || 99) - (Number(b.Urutan_Anak) || 99);
          if (sortBy === 'tahun') {
            var ta = Number(a.Tahun_Lahir_Perkiraan || (a.Tanggal_Lahir ? String(a.Tanggal_Lahir).slice(0, 4) : 9999));
            var tb = Number(b.Tahun_Lahir_Perkiraan || (b.Tanggal_Lahir ? String(b.Tanggal_Lahir).slice(0, 4) : 9999));
            return ta - tb;
          }
          return String(a.Nama_Lengkap).localeCompare(String(b.Nama_Lengkap));
        });

        if (!filtered.length) {
          grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><p style="margin:0;color:#5F685D;">Tidak ditemukan anggota yang cocok dengan filter tersebut.</p></div>';
          return;
        }

        grid.innerHTML = filtered.map(function (a) {
          var badge = a.Status_Hidup === 'Wafat' ? '<span class="badge badge-muted">Wafat</span>' : '<span class="badge badge-ok">Hidup</span>';
          var infoTambahan = 'Anak ke-' + (a.Urutan_Anak || 1) + (a.Domisili ? ' • ' + escapeHtml(a.Domisili) : '');
          return '<div class="dir-card">' +
            '<div class="dir-card-top" data-open-id="' + a.ID_Anggota + '">' +
              buatAvatarHtml(a, 'node-photo') +
              '<div style="min-width:0;flex:1;">' +
                '<div style="font-family:\'Lora\',Georgia,serif;font-weight:700;font-size:16px;line-height:1.25;">' + escapeHtml(a.Nama_Lengkap) + '</div>' +
                '<div style="font-size:13.5px;color:#5F685D;margin-top:2px;">' + escapeHtml(a.Cabang_Trah || 'Utama') + '</div>' +
                '<div style="font-size:13px;color:#5F685D;">' + infoTambahan + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="dir-card-foot">' +
              badge +
              '<button type="button" class="btn btn-outline btn-sm" data-focus-id="' + a.ID_Anggota + '">Lihat di Pohon</button>' +
            '</div>' +
          '</div>';
        }).join('');
      }

      draw();
      inp.oninput = draw;
      selCab.onchange = draw;
      selSt.onchange = draw;
      selSort.onchange = draw;

      grid.onclick = function (e) {
        var focusBtn = e.target.closest('[data-focus-id]');
        if (focusBtn) {
          TreeView.rootId = focusBtn.getAttribute('data-focus-id');
          Router.pergi('pohon');
          return;
        }
        var card = e.target.closest('[data-open-id]');
        if (card) bukaDetailAnggota(card.getAttribute('data-open-id'));
      };
    }
  });

  // ============================================
  // HALAMAN 4: ANTREAN USULAN KOREKSI (TAB STATUS + EMPTY STATE)
  // ============================================
  Router.daftar('koreksi', {
    muat: function () { return [['correction.list', {}], ['tree.getData', {}]]; },
    render: function (ctx) {
      return Promise.all([Q('correction.list', {}), Q('tree.getData', {})]).then(function (res) {
        if (ctx.basi()) return;
        var list = res[0] || [];
        var mapA = {};
        ((res[1] && res[1].anggota) || []).forEach(function (a) { mapA[a.ID_Anggota] = a; });

        var countPending = list.filter(function (u) { return u.Status === 'Pending'; }).length;
        var countSetuju = list.filter(function (u) { return u.Status === 'Disetujui'; }).length;
        var countTolak = list.filter(function (u) { return u.Status === 'Ditolak'; }).length;
        var tabAktif = HST.koreksiTab || 'Pending';
        var filtered = list.filter(function (u) { return u.Status === tabAktif; });

        var bodyHtml = '';
        if (!filtered.length) {
          bodyHtml =
            '<div class="empty-state">' +
              '<svg class="svg-ico" viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="#5F685D" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:10px;"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>' +
              '<h3 style="margin:0 0 6px;font-size:18px;">Tidak ada usulan koreksi pada status ini</h3>' +
              '<p style="margin:0;color:#5F685D;font-size:14.5px;">Anggota keluarga dapat mengajukan koreksi data langsung dari kartu profil di Pohon Keluarga atau Direktori.</p>' +
            '</div>';
        } else {
          bodyHtml =
            '<div class="tbl-wrap"><table class="data-table responsive-table"><thead><tr><th>Anggota</th><th>Pengusul</th><th>Isi Koreksi</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
            filtered.map(function (u) {
              var target = mapA[u.ID_Anggota];
              var cls = u.Status === 'Disetujui' ? 'badge-ok' : (u.Status === 'Ditolak' ? 'badge-bad' : 'badge-warn');
              var labelSt = u.Status === 'Pending' ? 'Menunggu' : u.Status;
              var aksi = u.Status === 'Pending'
                ? '<div style="display:flex;gap:6px;"><button class="btn btn-primary btn-sm" data-rev-id="' + u.ID_Usulan + '" data-rev-st="Disetujui">Setujui</button>' +
                  '<button class="btn btn-outline btn-sm" data-rev-id="' + u.ID_Usulan + '" data-rev-st="Ditolak">Tolak</button></div>'
                : '<span style="font-size:13px;color:#5F685D;">Oleh ' + escapeHtml(u.Ditinjau_Oleh || '-') + '</span>';
              return '<tr>' +
                '<td data-label="Anggota"><strong>' + escapeHtml(target ? target.Nama_Lengkap : u.ID_Anggota) + '</strong></td>' +
                '<td data-label="Pengusul">' + escapeHtml(u.Pengusul) + '</td>' +
                '<td data-label="Isi Koreksi">' + escapeHtml(u.Isi_Koreksi) + '</td>' +
                '<td data-label="Status"><span class="badge ' + cls + '">' + escapeHtml(labelSt) + '</span></td>' +
                '<td data-label="Aksi">' + aksi + '</td></tr>';
            }).join('') + '</tbody></table></div>';
        }

        ctx.el.innerHTML =
          '<div class="page-header"><div><h2>Antrean Usulan Koreksi</h2><p>Tinjau masukan perbaikan data dari anggota keluarga</p></div></div>' +
          '<div class="page-card">' +
            '<div class="tabs-bar">' +
              '<button type="button" class="tab-btn' + (tabAktif === 'Pending' ? ' active' : '') + '" data-kor-tab="Pending">Menunggu <span class="tab-count">' + countPending + '</span></button>' +
              '<button type="button" class="tab-btn' + (tabAktif === 'Disetujui' ? ' active' : '') + '" data-kor-tab="Disetujui">Disetujui <span class="tab-count">' + countSetuju + '</span></button>' +
              '<button type="button" class="tab-btn' + (tabAktif === 'Ditolak' ? ' active' : '') + '" data-kor-tab="Ditolak">Ditolak <span class="tab-count">' + countTolak + '</span></button>' +
            '</div>' +
            bodyHtml +
          '</div>';
      });
    },
    afterRender: function (el) {
      el.onclick = function (e) {
        var tab = e.target.closest('[data-kor-tab]');
        if (tab) {
          HST.koreksiTab = tab.getAttribute('data-kor-tab');
          Router.renderAktif(true);
          return;
        }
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
  // HALAMAN 5: KELOLA DATA (ANGGOTA & PERNIKAHAN SAJA)
  // ============================================
  Router.daftar('admin', {
    muat: function () { return [['tree.getData', {}]]; },
    render: function (ctx) {
      return Q('tree.getData', {}).then(function (data) {
        if (ctx.basi() || !data) return;
        CACHE_DATA = data;
        terapkanBranding(data.settings);
        var me = Sesi.me || {};
        var isSA = me.role === 'Super_Admin';
        var tab = HST.adminTab === 'pernikahan' ? 'pernikahan' : 'anggota';
        var anggota = data.anggota || [];
        var pernikahan = data.pernikahan || [];

        var mapA = {};
        anggota.forEach(function (a) { mapA[a.ID_Anggota] = a; });

        var tabelHtml = '';
        if (tab === 'anggota') {
          tabelHtml =
            '<div class="tbl-wrap"><table class="data-table responsive-table" id="adminTableAnggota">' +
              '<thead><tr><th>ID</th><th>Nama &amp; Panggilan</th><th>Cabang / Rumpun</th><th>Lahir / Urutan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
              anggota.map(function (a) {
                var bolehEdit = isSA || (String(a.Cabang_Trah || '').toLowerCase() === String(me.cabang || '').toLowerCase());
                var thn = a.Tahun_Lahir_Perkiraan || (a.Tanggal_Lahir ? String(a.Tanggal_Lahir).slice(0, 4) : '-');
                return '<tr data-search="' + escapeHtml((a.Nama_Lengkap + ' ' + a.Nama_Panggilan + ' ' + a.Cabang_Trah).toLowerCase()) + '">' +
                  '<td data-label="ID"><code>' + escapeHtml(a.ID_Anggota) + '</code></td>' +
                  '<td data-label="Nama"><strong>' + escapeHtml(a.Nama_Lengkap) + '</strong>' + (a.Nama_Panggilan ? '<div style="font-size:13px;color:#5F685D;">' + escapeHtml(a.Nama_Panggilan) + '</div>' : '') + '</td>' +
                  '<td data-label="Cabang">' + escapeHtml(a.Cabang_Trah) + '</td>' +
                  '<td data-label="Info">' + escapeHtml(thn) + ' • Anak ke-' + (a.Urutan_Anak || 1) + '</td>' +
                  '<td data-label="Status"><span class="badge ' + (a.Status_Hidup === 'Wafat' ? 'badge-muted' : 'badge-ok') + '">' + escapeHtml(a.Status_Hidup || 'Hidup') + '</span></td>' +
                  '<td data-label="Aksi"><div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                    '<button class="btn btn-outline btn-sm" data-view-agt="' + a.ID_Anggota + '">Lihat</button>' +
                    (bolehEdit ? '<button class="btn btn-outline-primary btn-sm" data-edit-agt="' + a.ID_Anggota + '">Edit</button>' : '') +
                  '</div></td></tr>';
              }).join('') +
            '</tbody></table></div>';
        } else {
          tabelHtml = !pernikahan.length
            ? '<div class="empty-state"><p style="margin:0;color:#5F685D;">Belum ada data pernikahan tercatat.</p></div>'
            : '<div class="tbl-wrap"><table class="data-table responsive-table" id="adminTableNikah">' +
              '<thead><tr><th>ID</th><th>Suami</th><th>Istri</th><th>Tanggal / Status</th><th>Aksi</th></tr></thead><tbody>' +
              pernikahan.map(function (n) {
                var suami = mapA[n.ID_Suami];
                var istri = mapA[n.ID_Istri];
                var namaS = suami ? suami.Nama_Lengkap : (n.ID_Suami + ' (Data tidak ada)');
                var namaI = istri ? istri.Nama_Lengkap : (n.ID_Istri + ' (Data tidak ada)');
                return '<tr data-search="' + escapeHtml((namaS + ' ' + namaI).toLowerCase()) + '">' +
                  '<td data-label="ID"><code>' + escapeHtml(n.ID_Nikah) + '</code></td>' +
                  '<td data-label="Suami"><strong>' + escapeHtml(namaS) + '</strong></td>' +
                  '<td data-label="Istri"><strong>' + escapeHtml(namaI) + '</strong></td>' +
                  '<td data-label="Status">' + escapeHtml(n.Tanggal_Nikah || '-') + ' • ' + escapeHtml(n.Status || 'Menikah') + ' (Ke-' + (n.Urutan_Pasangan || 1) + ')</td>' +
                  '<td data-label="Aksi"><div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                    '<button class="btn btn-outline-primary btn-sm" data-edit-nikah="' + n.ID_Nikah + '">Edit</button>' +
                    '<button class="btn btn-outline btn-sm" style="color:#C53030;border-color:#FCA5A5;" data-del-nikah="' + n.ID_Nikah + '">Hapus</button>' +
                  '</div></td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>';
        }

        ctx.el.innerHTML =
          '<div class="page-header">' +
            '<div><h2>Kelola Data Silsilah</h2>' +
            '<p>Akses: <strong>' + escapeHtml(formatPeran(me.role)) + '</strong>' + (me.cabang !== 'ALL' ? ' (Cabang: ' + escapeHtml(me.cabang) + ')' : '') + '</p></div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" id="btnTambahKeluargaInti" class="btn btn-primary">+ Tambah Keluarga Inti</button>' +
              '<button type="button" id="btnTambahAnggota" class="btn btn-outline-primary">+ Tambah Anggota</button>' +
              '<button type="button" id="btnTambahNikah" class="btn btn-outline">+ Tautkan Pernikahan</button>' +
            '</div>' +
          '</div>' +
          '<div class="page-card">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:12px;">' +
              '<div class="tabs-bar" style="border-bottom:none;padding-bottom:0;margin-bottom:0;">' +
                '<button type="button" class="tab-btn' + (tab === 'anggota' ? ' active' : '') + '" data-adm-tab="anggota">Data Anggota <span class="tab-count">' + anggota.length + '</span></button>' +
                '<button type="button" class="tab-btn' + (tab === 'pernikahan' ? ' active' : '') + '" data-adm-tab="pernikahan">Data Pernikahan <span class="tab-count">' + pernikahan.length + '</span></button>' +
              '</div>' +
              '<input type="search" id="adminTableSearch" placeholder="Cari di tabel ini..." style="min-height:40px;padding:6px 12px;border-radius:8px;border:1px solid #E6E0D3;min-width:220px;font-size:14.5px;">' +
            '</div>' +
            tabelHtml +
          '</div>';
      });
    },
    afterRender: function (el) {
      document.getElementById('btnTambahKeluargaInti').onclick = function () { bukaFormKeluargaInti(); };
      document.getElementById('btnTambahAnggota').onclick = function () { bukaFormAnggota(null); };
      document.getElementById('btnTambahNikah').onclick = function () { bukaFormPernikahan(); };

      var searchTbl = document.getElementById('adminTableSearch');
      if (searchTbl) {
        searchTbl.oninput = function () {
          var q = searchTbl.value.toLowerCase().trim();
          el.querySelectorAll('tbody tr').forEach(function (tr) {
            var txt = tr.getAttribute('data-search') || '';
            tr.style.display = (!q || txt.indexOf(q) !== -1) ? '' : 'none';
          });
        };
      }

      el.onclick = function (e) {
        var tabBtn = e.target.closest('[data-adm-tab]');
        if (tabBtn) {
          HST.adminTab = tabBtn.getAttribute('data-adm-tab');
          Router.renderAktif(true);
          return;
        }
        var viewBtn = e.target.closest('[data-view-agt]');
        if (viewBtn) {
          bukaDetailAnggota(viewBtn.getAttribute('data-view-agt'));
          return;
        }
        var editBtn = e.target.closest('[data-edit-agt]');
        if (editBtn) {
          var id = editBtn.getAttribute('data-edit-agt');
          var agt = (CACHE_DATA.anggota || []).find(function (x) { return x.ID_Anggota === id; });
          if (agt) bukaFormAnggota(agt);
          return;
        }
        var editNikahBtn = e.target.closest('[data-edit-nikah]');
        if (editNikahBtn) {
          var idNE = editNikahBtn.getAttribute('data-edit-nikah');
          var nkh = (CACHE_DATA.pernikahan || []).find(function (x) { return x.ID_Nikah === idNE; });
          if (nkh) bukaFormPernikahan(nkh);
          return;
        }
        var delNikahBtn = e.target.closest('[data-del-nikah]');
        if (delNikahBtn) {
          var idN = delNikahBtn.getAttribute('data-del-nikah');
          if (!win.confirm('Hapus data pernikahan ' + idN + '?')) return;
          delNikahBtn.disabled = true;
          T('marriage.delete', { id: idN }, { sesudah: [['tree.getData', {}]] })
            .then(function (r) {
              toast(r.message, 'ok');
              Router.muatUlang();
            })
            .catch(function (err) {
              delNikahBtn.disabled = false;
              toast(err.message, 'err');
            });
        }
      };
    }
  });

  // ============================================
  // HALAMAN 6: PENGATURAN (IDENTITAS, GANTI PIN, ADMIN & LOG)
  // ============================================
  Router.daftar('pengaturan', {
    muat: function () { return [['tree.getData', {}]]; },
    render: function (ctx) {
      var me = Sesi.me || {};
      var isSA = me.role === 'Super_Admin';
      var tab = HST.setTab || 'identitas';
      if (!isSA && tab === 'adminlog') tab = 'identitas';

      var reqs = [Q('tree.getData', {})];
      if (isSA && tab === 'adminlog') {
        reqs.push(Q('admin.list', {}));
        reqs.push(Q('admin.logs', {}));
      }

      return Promise.all(reqs).then(function (allRes) {
        var data = allRes[0];
        if (ctx.basi() || !data) return;
        CACHE_DATA = data;
        terapkanBranding(data.settings);
        var settings = data.settings || { SITE_NAME: 'SilsilahKu', SITE_TAGLINE: 'Arsip Silsilah Keluarga', SITE_LOGO_ID: '', SITE_LOGO_URL: '' };

        var bodyHtml = '';
        if (tab === 'adminlog' && isSA) {
          var admins = allRes[1] || [];
          var logs = allRes[2] || [];
          CACHE_DATA.admins = admins;
          bodyHtml =
            '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">' +
              '<h3 style="margin:0;font-size:18px;color:#26402B;">Daftar Admin Cabang &amp; Pengelola</h3>' +
              '<button type="button" id="btnTambahAdmin" class="btn btn-primary btn-sm">+ Tambah Admin</button>' +
            '</div>' +
            (!admins.length ? '<p style="color:#5F685D;">Belum ada Admin Cabang tambahan (saat ini hanya Super Admin utama ADM-0001).</p>' :
              '<div class="tbl-wrap" style="margin-bottom:24px;"><table class="data-table responsive-table"><thead><tr><th>ID</th><th>Nama Admin</th><th>Peran</th><th>Cabang</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
              admins.map(function (adm) {
                return '<tr><td data-label="ID"><code>' + escapeHtml(adm.ID_Admin) + '</code></td>' +
                  '<td data-label="Nama"><strong>' + escapeHtml(adm.Nama_Admin) + '</strong></td>' +
                  '<td data-label="Peran">' + escapeHtml(formatPeran(adm.Peran)) + '</td>' +
                  '<td data-label="Cabang">' + escapeHtml(adm.Cabang_Trah || 'ALL') + '</td>' +
                  '<td data-label="Status"><span class="badge ' + (adm.Status_Aktif === 'Aktif' ? 'badge-ok' : 'badge-muted') + '">' + escapeHtml(adm.Status_Aktif) + '</span></td>' +
                  '<td data-label="Aksi"><button class="btn btn-outline-primary btn-sm" data-edit-adm="' + adm.ID_Admin + '">Edit</button></td></tr>';
              }).join('') + '</tbody></table></div>') +
            '<h3 style="margin:18px 0 10px;font-size:18px;color:#26402B;">Riwayat Aktivitas Terbaru</h3>' +
            (!logs.length ? '<p style="color:#5F685D;">Belum ada catatan aktivitas.</p>' :
              '<div class="tbl-wrap"><table class="data-table responsive-table"><thead><tr><th>Waktu</th><th>Aktor</th><th>Aksi</th><th>Ringkasan</th></tr></thead><tbody>' +
              logs.slice(0, 30).map(function (l) {
                return '<tr><td data-label="Waktu" style="font-size:13px;color:#5F685D;">' + escapeHtml(String(l.Timestamp || '').slice(0, 16).replace('T', ' ')) + '</td>' +
                  '<td data-label="Aktor"><strong>' + escapeHtml(l.Aktor) + '</strong></td>' +
                  '<td data-label="Aksi"><code>' + escapeHtml(l.Aksi) + '</code></td>' +
                  '<td data-label="Ringkasan">' + escapeHtml(l.Ringkasan) + '</td></tr>';
              }).join('') + '</tbody></table></div>');
        } else {
          bodyHtml =
            '<div class="grid-2">' +
              (isSA ?
                '<form id="formPengaturanWeb" style="background:#F7F5F0;padding:18px;border-radius:12px;border:1px solid #E6E0D3;">' +
                  '<h3 style="margin:0 0 12px;font-size:18px;color:#26402B;">Identitas &amp; Logo Website</h3>' +
                  '<div class="field-group"><label for="setSiteName">Nama Website</label><input id="setSiteName" required value="' + escapeHtml(settings.SITE_NAME) + '"></div>' +
                  '<div class="field-group"><label for="setSiteTag">Tagline / Subjudul</label><input id="setSiteTag" value="' + escapeHtml(settings.SITE_TAGLINE) + '"></div>' +
                  '<div class="field-group"><label for="setLogoFile">Unggah Logo Website (Opsional)</label><input type="file" id="setLogoFile" accept="image/*">' +
                    (settings.SITE_LOGO_URL ? '<div style="margin-top:6px;display:flex;align-items:center;gap:10px;"><img src="' + escapeHtml(settings.SITE_LOGO_URL) + '" style="width:42px;height:42px;border-radius:8px;object-fit:cover;"><span style="font-size:13px;color:#5F685D;">Logo aktif saat ini</span></div>' : '') +
                  '</div>' +
                  '<button type="submit" id="btnSimpanWeb" class="btn btn-primary">Simpan Identitas Website</button>' +
                '</form>' : '') +
              '<form id="formGantiPin" style="background:#F7F5F0;padding:18px;border-radius:12px;border:1px solid #E6E0D3;">' +
                '<h3 style="margin:0 0 12px;font-size:18px;color:#26402B;">Ganti PIN / Password Admin</h3>' +
                '<div class="field-group"><label for="pinLama">PIN Lama</label><input type="password" id="pinLama" required autocomplete="off"></div>' +
                '<div class="field-group"><label for="pinBaru">PIN Baru (minimal 4 karakter)</label><input type="password" id="pinBaru" required minlength="4" autocomplete="off"></div>' +
                '<div class="field-group"><label for="pinKonfirm">Ulangi PIN Baru</label><input type="password" id="pinKonfirm" required minlength="4" autocomplete="off"></div>' +
                '<button type="submit" id="btnSimpanPin" class="btn btn-primary">Perbarui PIN Admin</button>' +
              '</form>' +
            '</div>';
        }

        ctx.el.innerHTML =
          '<div class="page-header">' +
            '<div><h2>Pengaturan Website &amp; Keamanan</h2>' +
            '<p>Kelola identitas website, PIN admin, dan hak akses pengelola</p></div>' +
          '</div>' +
          '<div class="page-card">' +
            '<div class="tabs-bar">' +
              '<button type="button" class="tab-btn' + (tab === 'identitas' ? ' active' : '') + '" data-set-tab="identitas">Identitas &amp; PIN</button>' +
              (isSA ? '<button type="button" class="tab-btn' + (tab === 'adminlog' ? ' active' : '') + '" data-set-tab="adminlog">Admin &amp; Log</button>' : '') +
            '</div>' +
            bodyHtml +
          '</div>';
      });
    },
    afterRender: function (el) {
      var formWeb = document.getElementById('formPengaturanWeb');
      if (formWeb) {
        var curSet = CACHE_DATA.settings || {};
        var uploadedLogo = { ID_File_Foto: curSet.SITE_LOGO_ID || '', URL_Foto: curSet.SITE_LOGO_URL || '' };
        var logoInput = document.getElementById('setLogoFile');
        if (logoInput) {
          logoInput.onchange = function (e) {
            var file = e.target.files[0];
            if (!file) return;
            kompresGambar(file, 256, function (b64) {
              toast('Mengunggah logo...', 'ok');
              T('photo.upload', { base64: b64, mimeType: 'image/jpeg', fileName: 'logo-' + file.name })
                .then(function (r) {
                  uploadedLogo = r;
                  toast('Logo siap disimpan!', 'ok');
                })
                .catch(function (err) { toast(err.message, 'err'); });
            });
          };
        }
        formWeb.onsubmit = function (e) {
          e.preventDefault();
          var btn = document.getElementById('btnSimpanWeb');
          btn.disabled = true;
          T('settings.save', {
            SITE_NAME: document.getElementById('setSiteName').value,
            SITE_TAGLINE: document.getElementById('setSiteTag').value,
            SITE_LOGO_ID: uploadedLogo.ID_File_Foto,
            SITE_LOGO_URL: uploadedLogo.URL_Foto
          }, { sesudah: [['tree.getData', {}]] })
            .then(function (r) {
              btn.disabled = false;
              toast(r.message, 'ok');
              Router.muatUlang();
            })
            .catch(function (err) {
              btn.disabled = false;
              toast(err.message, 'err');
            });
        };
      }

      var formPin = document.getElementById('formGantiPin');
      if (formPin) {
        formPin.onsubmit = function (e) {
          e.preventDefault();
          var pLama = document.getElementById('pinLama').value;
          var pBaru = document.getElementById('pinBaru').value;
          var pKonf = document.getElementById('pinKonfirm').value;
          if (pBaru !== pKonf) {
            toast('Konfirmasi PIN baru tidak cocok.', 'err');
            return;
          }
          var btn = document.getElementById('btnSimpanPin');
          btn.disabled = true;
          T('auth.changePin', { pinLama: pLama, pinBaru: pBaru })
            .then(function (r) {
              btn.disabled = false;
              formPin.reset();
              toast(r.message, 'ok');
            })
            .catch(function (err) {
              btn.disabled = false;
              toast(err.message, 'err');
            });
        };
      }

      var btnAddAdm = document.getElementById('btnTambahAdmin');
      if (btnAddAdm) btnAddAdm.onclick = function () { bukaFormAdmin(null); };

      el.onclick = function (e) {
        var tabBtn = e.target.closest('[data-set-tab]');
        if (tabBtn) {
          HST.setTab = tabBtn.getAttribute('data-set-tab');
          Router.renderAktif(true);
          return;
        }
        var editAdmBtn = e.target.closest('[data-edit-adm]');
        if (editAdmBtn) {
          var idAdm = editAdmBtn.getAttribute('data-edit-adm');
          var adm = (CACHE_DATA.admins || []).find(function (x) { return x.ID_Admin === idAdm; });
          if (adm) bukaFormAdmin(adm);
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

    var isAdmin = Sesi.me && (Sesi.me.role === 'Super_Admin' || Sesi.me.role === 'Admin_Cabang');
    var adminBtns = isAdmin
      ? '<button type="button" id="btnQuickPasangan" class="btn btn-outline-primary btn-sm">+ Tambah Pasangan</button>' +
        '<button type="button" id="btnQuickAnak" class="btn btn-primary btn-sm">+ Tambah Anak</button>'
      : '';

    document.getElementById('profilNamaJudul').textContent = a.Nama_Lengkap;
    document.getElementById('profilBody').innerHTML =
      '<div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-bottom:16px;">' +
        buatAvatarHtml(a, 'node-photo') +
        '<div>' +
          '<h3 style="margin:0;font-size:20px;">' + escapeHtml(a.Nama_Lengkap) + '</h3>' +
          '<div style="color:#5F685D;">' + escapeHtml(a.Nama_Panggilan || '') + ' • ' + escapeHtml(a.Cabang_Trah || 'Utama') + ' (' + escapeHtml(a.Status_Garis === 'Menantu' ? 'Menantu' : 'Garis Utama') + ')</div>' +
          '<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">' +
            adminBtns +
            '<button type="button" id="btnFokusPohon" class="btn btn-accent btn-sm">Fokus Bagan</button>' +
            waBtn +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="grid-2" style="background:#F7F5F0;padding:14px;border-radius:10px;margin-bottom:16px;border:1px solid #E6E0D3;">' +
        '<div><strong>Lahir:</strong> ' + escapeHtml(lahir) + (a.Tempat_Lahir ? ' (' + escapeHtml(a.Tempat_Lahir) + ')' : '') + '</div>' +
        '<div><strong>Urutan &amp; Status:</strong> Anak ke-' + (a.Urutan_Anak || 1) + ' (' + escapeHtml(a.Status_Anak || 'Kandung') + ')</div>' +
        '<div><strong>Ayah:</strong> ' + escapeHtml(ayah ? ayah.Nama_Lengkap : '-') + '</div>' +
        '<div><strong>Ibu:</strong> ' + escapeHtml(ibu ? ibu.Nama_Lengkap : '-') + '</div>' +
        '<div><strong>Domisili:</strong> ' + escapeHtml(a.Domisili || '-') + '</div>' +
        '<div><strong>Status Hidup:</strong> ' + escapeHtml(a.Status_Hidup || 'Hidup') + (a.Tanggal_Wafat ? ' (' + escapeHtml(a.Tanggal_Wafat) + ')' : '') + '</div>' +
      '</div>' +
      '<details style="border:1px solid #E6E0D3;border-radius:10px;padding:12px;">' +
        '<summary style="cursor:pointer;font-weight:700;color:#2D5A43;">Ada salah ketik? Usulkan Koreksi Data</summary>' +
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
    if (isAdmin) {
      document.getElementById('btnQuickPasangan').onclick = function () {
        tutupModal('modalProfil');
        bukaFormAnggota(null, { mode: 'pasangan', partner: a });
      };
      document.getElementById('btnQuickAnak').onclick = function () {
        tutupModal('modalProfil');
        bukaFormAnggota(null, { mode: 'anak', parent: a });
      };
    }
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
  // FORM TAMBAH / EDIT ANGGOTA & PERNIKAHAN
  // ============================================
  function bukaFormKeluargaInti() {
    var me = Sesi.me || {};
    var defaultCabang = me.cabang !== 'ALL' ? me.cabang : 'Utama';
    var list = CACHE_DATA.anggota || [];
    var optL = '<option value="">-- Buat Data Suami Baru --</option>' +
      list.filter(function (x) { return x.Jenis_Kelamin === 'L'; })
        .map(function (x) { return '<option value="' + x.ID_Anggota + '">' + escapeHtml(x.Nama_Lengkap) + ' (' + escapeHtml(x.Cabang_Trah || 'Utama') + ')</option>'; }).join('');
    var optP = '<option value="">-- Buat Data Istri Baru --</option>' +
      list.filter(function (x) { return x.Jenis_Kelamin === 'P'; })
        .map(function (x) { return '<option value="' + x.ID_Anggota + '">' + escapeHtml(x.Nama_Lengkap) + ' (' + escapeHtml(x.Cabang_Trah || 'Utama') + ')</option>'; }).join('');

    document.getElementById('judulFormAnggota').textContent = 'Tambah 1 Keluarga Inti (Suami, Istri & Anak)';
    var form = document.getElementById('formAnggota');
    form.innerHTML =
      '<div class="form-context-banner">Isi Suami, Istri, dan Anak-anak sekaligus di satu layar. Semuanya akan otomatis tersambung di bagan.</div>' +
      '<div class="field-group"><label>Cabang / Rumpun Keluarga</label><input id="kiCabang" value="' + escapeHtml(defaultCabang) + '"' + (me.role === 'Admin_Cabang' ? ' readonly' : '') + '></div>' +

      '<div class="form-section">' +
        '<div class="form-section-title">1. Data Suami</div>' +
        '<div class="field-group"><label>Pilih Anggota atau Buat Baru</label><select id="kiSuamiSelect">' + optL + '</select></div>' +
        '<div id="kiSuamiBaruBox" class="grid-2">' +
          '<div class="field-group" style="margin-bottom:0;"><label>Nama Lengkap Suami *</label><input id="kiSuamiNama" placeholder="Contoh: Ahmad Siregar"></div>' +
          '<div class="field-group" style="margin-bottom:0;"><label>Posisi di Bagan</label><select id="kiSuamiGaris"><option value="Garis_Utama">Keturunan Asli / Sesepuh</option><option value="Menantu">Menantu</option></select></div>' +
        '</div>' +
      '</div>' +

      '<div class="form-section">' +
        '<div class="form-section-title">2. Data Istri</div>' +
        '<div class="field-group"><label>Pilih Anggota atau Buat Baru</label><select id="kiIstriSelect">' + optP + '</select></div>' +
        '<div id="kiIstriBaruBox" class="grid-2">' +
          '<div class="field-group" style="margin-bottom:0;"><label>Nama Lengkap Istri *</label><input id="kiIstriNama" placeholder="Contoh: Siti Nurhayati"></div>' +
          '<div class="field-group" style="margin-bottom:0;"><label>Posisi di Bagan</label><select id="kiIstriGaris"><option value="Menantu" selected>Menantu</option><option value="Garis_Utama">Keturunan Asli / Sesepuh</option></select></div>' +
        '</div>' +
      '</div>' +

      '<div class="form-section">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
          '<div class="form-section-title" style="margin:0;">3. Daftar Anak (Opsional)</div>' +
          '<button type="button" id="btnAddAnakRow" class="btn btn-outline-primary btn-sm">+ Tambah Baris Anak</button>' +
        '</div>' +
        '<div id="kiAnakList" style="display:flex;flex-direction:column;gap:8px;"></div>' +
        '<span class="form-helper">Kosongkan nama anak jika pasangan ini belum memiliki anak.</span>' +
      '</div>' +

      '<div class="modal-footer">' +
        '<button type="button" class="btn btn-ghost" data-close-modal="modalAnggota">Batal</button>' +
        '<button type="submit" id="btnSimpanKI" class="btn btn-primary">Simpan Keluarga Inti</button>' +
      '</div>';

    bukaModal('modalAnggota');

    var sSel = document.getElementById('kiSuamiSelect');
    var iSel = document.getElementById('kiIstriSelect');
    sSel.onchange = function () { document.getElementById('kiSuamiBaruBox').classList.toggle('hidden', !!sSel.value); };
    iSel.onchange = function () { document.getElementById('kiIstriBaruBox').classList.toggle('hidden', !!iSel.value); };

    var anakListEl = document.getElementById('kiAnakList');
    function tambahBarisAnak() {
      var idx = anakListEl.children.length + 1;
      var row = document.createElement('div');
      row.className = 'ki-anak-row';
      row.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr) 120px 70px auto;gap:8px;align-items:center;';
      row.innerHTML =
        '<input type="text" class="ki-anak-nama" placeholder="Nama Anak ke-' + idx + '" style="min-height:40px;padding:6px 10px;border:1px solid #E6E0D3;border-radius:8px;font-size:15px;">' +
        '<select class="ki-anak-jk" style="min-height:40px;padding:6px 8px;border:1px solid #E6E0D3;border-radius:8px;font-size:14.5px;"><option value="L">Laki-laki</option><option value="P">Perempuan</option></select>' +
        '<input type="number" class="ki-anak-urutan" min="1" value="' + idx + '" title="Urutan anak" style="min-height:40px;padding:6px 8px;border:1px solid #E6E0D3;border-radius:8px;font-size:14.5px;">' +
        '<button type="button" class="btn btn-outline btn-sm ki-anak-del" title="Hapus baris" style="min-height:40px;">✕</button>';
      anakListEl.appendChild(row);
    }
    tambahBarisAnak();
    document.getElementById('btnAddAnakRow').onclick = tambahBarisAnak;
    anakListEl.onclick = function (e) {
      var del = e.target.closest('.ki-anak-del');
      if (del) del.closest('.ki-anak-row').remove();
    };

    form.onsubmit = function (e) {
      e.preventDefault();
      var cabang = document.getElementById('kiCabang').value.trim() || 'Utama';
      var idSuami = sSel.value;
      var namaSuami = document.getElementById('kiSuamiNama').value.trim();
      var idIstri = iSel.value;
      var namaIstri = document.getElementById('kiIstriNama').value.trim();

      if (!idSuami && !namaSuami) { toast('Isi Nama Suami atau pilih dari daftar.', 'warn'); return; }
      if (!idIstri && !namaIstri) { toast('Isi Nama Istri atau pilih dari daftar.', 'warn'); return; }

      var anakPayload = [];
      anakListEl.querySelectorAll('.ki-anak-row').forEach(function (r) {
        var nm = r.querySelector('.ki-anak-nama').value.trim();
        if (nm) {
          anakPayload.push({
            Nama_Lengkap: nm,
            Jenis_Kelamin: r.querySelector('.ki-anak-jk').value,
            Urutan_Anak: Number(r.querySelector('.ki-anak-urutan').value) || 1
          });
        }
      });

      var btn = document.getElementById('btnSimpanKI');
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';

      var p = Promise.resolve();
      if (!idSuami) {
        p = p.then(function () {
          return T('member.save', {
            Nama_Lengkap: namaSuami,
            Jenis_Kelamin: 'L',
            Cabang_Trah: cabang,
            Status_Garis: document.getElementById('kiSuamiGaris').value
          }).then(function (r) { idSuami = r.id; });
        });
      }
      if (!idIstri) {
        p = p.then(function () {
          return T('member.save', {
            Nama_Lengkap: namaIstri,
            Jenis_Kelamin: 'P',
            Cabang_Trah: cabang,
            Status_Garis: document.getElementById('kiIstriGaris').value
          }).then(function (r) { idIstri = r.id; });
        });
      }

      p = p.then(function () {
        var sudahNikah = (CACHE_DATA.pernikahan || []).some(function (n) {
          return n.ID_Suami === idSuami && n.ID_Istri === idIstri;
        });
        if (sudahNikah) return Promise.resolve();
        return T('marriage.save', { ID_Suami: idSuami, ID_Istri: idIstri });
      });

      anakPayload.forEach(function (anak) {
        p = p.then(function () {
          return T('member.save', {
            Nama_Lengkap: anak.Nama_Lengkap,
            Jenis_Kelamin: anak.Jenis_Kelamin,
            Urutan_Anak: anak.Urutan_Anak,
            Cabang_Trah: cabang,
            Status_Garis: 'Garis_Utama',
            ID_Ayah: idSuami,
            ID_Ibu: idIstri
          });
        });
      });

      p.then(function () {
        return Q('tree.getData', { _fresh: true }, { paksa: true });
      }).then(function () {
        toast('Keluarga inti berhasil disimpan dan tersambung!', 'ok');
        tutupModal('modalAnggota');
        Router.muatUlang();
      }).catch(function (err) {
        btn.disabled = false;
        btn.textContent = 'Simpan Keluarga Inti';
        toast(err.message, 'err');
      });
    };
  }

  function bukaFormAnggota(agt, opts) {
    opts = opts || {};
    var me = Sesi.me || {};
    var isEdit = !!agt;
    var list = CACHE_DATA.anggota || [];
    var nikahList = CACHE_DATA.pernikahan || [];

    var defaultCabang = me.cabang !== 'ALL' ? me.cabang : 'Utama';
    var a = agt || {
      Jenis_Kelamin: 'L', Status_Anak: 'Kandung', Status_Hidup: 'Hidup',
      Status_Garis: 'Garis_Utama', Urutan_Anak: 1, Cabang_Trah: defaultCabang
    };

    var bannerHtml = '';
    if (!isEdit && opts.mode === 'pasangan' && opts.partner) {
      var ptn = opts.partner;
      a.Jenis_Kelamin = ptn.Jenis_Kelamin === 'L' ? 'P' : 'L';
      a.Status_Garis = 'Menantu';
      a.Cabang_Trah = ptn.Cabang_Trah || defaultCabang;
      bannerHtml = '<div class="form-context-banner">Menambahkan pasangan untuk <strong>' + escapeHtml(ptn.Nama_Lengkap) + '</strong>. Setelah disimpan, pernikahan otomatis tertaut di bagan.</div>';
    } else if (!isEdit && opts.mode === 'anak' && opts.parent) {
      var prt = opts.parent;
      a.Status_Garis = 'Garis_Utama';
      a.Cabang_Trah = prt.Cabang_Trah || defaultCabang;
      var relNikah = nikahList.find(function (n) { return n.ID_Suami === prt.ID_Anggota || n.ID_Istri === prt.ID_Anggota; });
      if (relNikah) {
        a.ID_Ayah = relNikah.ID_Suami;
        a.ID_Ibu = relNikah.ID_Istri;
      } else if (prt.Jenis_Kelamin === 'L') {
        a.ID_Ayah = prt.ID_Anggota;
      } else {
        a.ID_Ibu = prt.ID_Anggota;
      }
      var jmlAnak = list.filter(function (x) { return x.ID_Ayah === prt.ID_Anggota || x.ID_Ibu === prt.ID_Anggota; }).length;
      a.Urutan_Anak = jmlAnak + 1;
      bannerHtml = '<div class="form-context-banner">Menambahkan anak ke-' + a.Urutan_Anak + ' dari <strong>' + escapeHtml(prt.Nama_Lengkap) + '</strong>. Kartu akan langsung muncul di bawah orang tua.</div>';
    }

    function optParent(jk, selId) {
      return '<option value="">-- Tidak Ada / Belum Tercatat --</option>' +
        list.filter(function (x) { return x.ID_Anggota !== a.ID_Anggota && x.Jenis_Kelamin === jk; })
          .map(function (x) { return '<option value="' + x.ID_Anggota + '"' + (x.ID_Anggota === selId ? ' selected' : '') + '>' + escapeHtml(x.Nama_Lengkap) + '</option>'; }).join('');
    }

    document.getElementById('judulFormAnggota').textContent = isEdit
      ? ('Edit: ' + a.Nama_Lengkap)
      : (opts.mode === 'pasangan' ? 'Tambah Pasangan' : (opts.mode === 'anak' ? 'Tambah Anak' : 'Tambah Anggota Baru'));

    var form = document.getElementById('formAnggota');
    form.innerHTML =
      bannerHtml +
      '<div class="form-section">' +
        '<div class="form-section-title">1. Data Utama (Wajib)</div>' +
        '<div class="grid-2">' +
          '<div class="field-group"><label>Nama Lengkap *</label><input id="fNama" required placeholder="Contoh: Budi Santoso" value="' + escapeHtml(a.Nama_Lengkap || '') + '"></div>' +
          '<div class="field-group"><label>Jenis Kelamin</label><select id="fJK"><option value="L"' + (a.Jenis_Kelamin === 'L' ? ' selected' : '') + '>Laki-laki</option><option value="P"' + (a.Jenis_Kelamin === 'P' ? ' selected' : '') + '>Perempuan</option></select></div>' +
        '</div>' +
        '<div class="field-group" style="margin-bottom:0;">' +
          '<label>Posisi di Bagan Silsilah</label>' +
          '<select id="fGaris">' +
            '<option value="Garis_Utama"' + (a.Status_Garis !== 'Menantu' ? ' selected' : '') + '>Keturunan Asli / Sesepuh (Kotak garis tegas)</option>' +
            '<option value="Menantu"' + (a.Status_Garis === 'Menantu' ? ' selected' : '') + '>Menantu / Pasangan Masuk (Kotak putus-putus di sebelah pasangan)</option>' +
          '</select>' +
        '</div>' +
      '</div>' +

      '<div class="form-section">' +
        '<div class="form-section-title">2. Hubungan Orang Tua &amp; Urutan Anak</div>' +
        '<div class="grid-2">' +
          '<div class="field-group"><label>Ayah</label><select id="fAyah">' + optParent('L', a.ID_Ayah) + '</select></div>' +
          '<div class="field-group"><label>Ibu</label><select id="fIbu">' + optParent('P', a.ID_Ibu) + '</select></div>' +
        '</div>' +
        '<div class="field-group" style="margin-bottom:0;">' +
          '<label>Urutan Anak ke-</label>' +
          '<input type="number" id="fUrutan" min="1" value="' + (a.Urutan_Anak || 1) + '">' +
          '<span class="form-helper">Dipakai sistem untuk membedakan kakak vs adik serta sebutan Pakde/Budhe vs Paklik/Bulik.</span>' +
        '</div>' +
      '</div>' +

      '<details class="form-section"' + (isEdit ? ' open' : '') + '>' +
        '<summary class="form-section-title" style="cursor:pointer;margin-bottom:0;">3. Info Pelengkap (Opsional — klik untuk buka)</summary>' +
        '<div class="grid-2" style="margin-top:12px;">' +
          '<div class="field-group"><label>Nama Panggilan</label><input id="fPanggilan" value="' + escapeHtml(a.Nama_Panggilan || '') + '"></div>' +
          '<div class="field-group"><label>Cabang / Rumpun Keluarga</label><input id="fCabang" placeholder="Misal: Utama, Cabang Surabaya" value="' + escapeHtml(a.Cabang_Trah || 'Utama') + '"' + (me.role === 'Admin_Cabang' ? ' readonly' : '') + '></div>' +
          '<div class="field-group"><label>Tanggal Lahir</label><input type="date" id="fTglLahir" value="' + escapeHtml(a.Tanggal_Lahir || '') + '"></div>' +
          '<div class="field-group"><label>Tahun Lahir Perkiraan</label><input type="number" id="fThnLahir" placeholder="Misal: 1945" value="' + escapeHtml(a.Tahun_Lahir_Perkiraan || '') + '"></div>' +
          '<div class="field-group"><label>Status Anak</label><select id="fStatusAnak"><option value="Kandung"' + (a.Status_Anak === 'Kandung' ? ' selected' : '') + '>Kandung</option><option value="Angkat"' + (a.Status_Anak === 'Angkat' ? ' selected' : '') + '>Angkat</option><option value="Tiri"' + (a.Status_Anak === 'Tiri' ? ' selected' : '') + '>Tiri</option></select></div>' +
          '<div class="field-group"><label>Status Hidup</label><select id="fHidup"><option value="Hidup"' + (a.Status_Hidup !== 'Wafat' ? ' selected' : '') + '>Hidup</option><option value="Wafat"' + (a.Status_Hidup === 'Wafat' ? ' selected' : '') + '>Wafat</option></select></div>' +
          '<div class="field-group"><label>Domisili</label><input id="fDomisili" value="' + escapeHtml(a.Domisili || '') + '"></div>' +
          '<div class="field-group"><label>No. WhatsApp</label><input id="fWA" placeholder="08..." value="' + escapeHtml(a.No_WA || '') + '"></div>' +
        '</div>' +
        '<div class="field-group" style="margin-bottom:0;"><label>Foto Profil (Otomatis dikompres sebelum unggah)</label><input type="file" id="fFotoInput" accept="image/*"></div>' +
      '</details>' +

      '<div class="modal-footer">' +
        (isEdit ? '<button type="button" id="btnHapusAgt" class="btn btn-danger" style="margin-right:auto;">Hapus</button>' : '') +
        '<button type="button" class="btn btn-ghost" data-close-modal="modalAnggota">Batal</button>' +
        '<button type="submit" id="btnSimpanAgt" class="btn btn-primary">' + (opts.mode === 'pasangan' ? 'Simpan &amp; Tautkan Pasangan' : 'Simpan Data') + '</button>' +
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

      if (!isEdit && opts.mode === 'pasangan' && opts.partner) {
        var ptn = opts.partner;
        T('member.save', payload)
          .then(function (r) {
            var idSuami = payload.Jenis_Kelamin === 'L' ? r.id : ptn.ID_Anggota;
            var idIstri = payload.Jenis_Kelamin === 'P' ? r.id : ptn.ID_Anggota;
            return T('marriage.save', { ID_Suami: idSuami, ID_Istri: idIstri }, { sesudah: [['tree.getData', {}]] });
          })
          .then(function () {
            toast('Pasangan berhasil ditambahkan dan ditautkan ke bagan!', 'ok');
            tutupModal('modalAnggota');
            Router.muatUlang();
          })
          .catch(function (err) {
            btn.disabled = false;
            toast(err.message, 'err');
          });
        return;
      }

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

  function bukaFormPernikahan(nikah) {
    var isEdit = !!nikah;
    var n = nikah || { Status: 'Menikah', Urutan_Pasangan: 1 };
    var list = CACHE_DATA.anggota || [];
    var optL = list.filter(function (x) { return x.Jenis_Kelamin === 'L'; }).map(function (x) { return '<option value="' + x.ID_Anggota + '"' + (x.ID_Anggota === n.ID_Suami ? ' selected' : '') + '>' + escapeHtml(x.Nama_Lengkap) + '</option>'; }).join('');
    var optP = list.filter(function (x) { return x.Jenis_Kelamin === 'P'; }).map(function (x) { return '<option value="' + x.ID_Anggota + '"' + (x.ID_Anggota === n.ID_Istri ? ' selected' : '') + '>' + escapeHtml(x.Nama_Lengkap) + '</option>'; }).join('');

    document.getElementById('judulFormAnggota').textContent = isEdit ? ('Edit Pernikahan ' + n.ID_Nikah) : 'Tautkan Pernikahan';
    var form = document.getElementById('formAnggota');
    form.innerHTML =
      '<div class="field-group"><label>Suami</label><select id="nSuami">' + optL + '</select></div>' +
      '<div class="field-group"><label>Istri</label><select id="nIstri">' + optP + '</select></div>' +
      '<div class="grid-2">' +
        '<div class="field-group"><label>Tanggal Pernikahan</label><input type="date" id="nTgl" value="' + escapeHtml(n.Tanggal_Nikah || '') + '"></div>' +
        '<div class="field-group"><label>Status</label><select id="nStatus"><option value="Menikah"' + (n.Status === 'Menikah' ? ' selected' : '') + '>Menikah</option><option value="Cerai"' + (n.Status === 'Cerai' ? ' selected' : '') + '>Cerai</option><option value="Wafat"' + (n.Status === 'Wafat' ? ' selected' : '') + '>Wafat</option></select></div>' +
      '</div>' +
      '<div class="field-group"><label>Urutan Pasangan ke-</label><input type="number" id="nUrutan" min="1" value="' + (n.Urutan_Pasangan || 1) + '"></div>' +
      '<div class="modal-footer">' +
        '<button type="button" class="btn btn-ghost" data-close-modal="modalAnggota">Batal</button>' +
        '<button type="submit" class="btn btn-primary">Simpan Pernikahan</button>' +
      '</div>';
    bukaModal('modalAnggota');
    form.onsubmit = function (e) {
      e.preventDefault();
      T('marriage.save', {
        ID_Nikah: n.ID_Nikah || '',
        ID_Suami: document.getElementById('nSuami').value,
        ID_Istri: document.getElementById('nIstri').value,
        Tanggal_Nikah: document.getElementById('nTgl').value,
        Status: document.getElementById('nStatus').value,
        Urutan_Pasangan: document.getElementById('nUrutan').value
      }, { sesudah: [['tree.getData', {}]] })
        .then(function (r) {
          toast(r.message, 'ok');
          tutupModal('modalAnggota');
          Router.muatUlang();
        })
        .catch(function (err) { toast(err.message, 'err'); });
    };
  }

  function bukaFormAdmin(adm) {
    var isEdit = !!adm;
    var a = adm || { Peran: 'Admin_Cabang', Cabang_Trah: 'Utama', Status_Aktif: 'Aktif' };
    document.getElementById('judulFormAnggota').textContent = isEdit ? ('Edit Admin: ' + a.Nama_Admin) : 'Tambah Admin Baru';
    var form = document.getElementById('formAnggota');
    form.innerHTML =
      '<div class="field-group"><label>Nama Admin *</label><input id="admNama" required value="' + escapeHtml(a.Nama_Admin || '') + '"></div>' +
      '<div class="grid-2">' +
        '<div class="field-group"><label>Peran</label><select id="admPeran"><option value="Admin_Cabang"' + (a.Peran !== 'Super_Admin' ? ' selected' : '') + '>Admin Cabang</option><option value="Super_Admin"' + (a.Peran === 'Super_Admin' ? ' selected' : '') + '>Super Admin</option></select></div>' +
        '<div class="field-group"><label>Cabang yang Dikelola</label><input id="admCabang" value="' + escapeHtml(a.Cabang_Trah || 'Utama') + '"></div>' +
      '</div>' +
      '<div class="grid-2">' +
        '<div class="field-group"><label>PIN ' + (isEdit ? '(Kosongkan jika tidak diubah)' : '* (min 4 digit)') + '</label><input type="password" id="admPin" ' + (isEdit ? '' : 'required minlength="4"') + ' autocomplete="off"></div>' +
        '<div class="field-group"><label>Status</label><select id="admStatus"><option value="Aktif"' + (a.Status_Aktif !== 'Nonaktif' ? ' selected' : '') + '>Aktif</option><option value="Nonaktif"' + (a.Status_Aktif === 'Nonaktif' ? ' selected' : '') + '>Nonaktif</option></select></div>' +
      '</div>' +
      '<div class="modal-footer">' +
        '<button type="button" class="btn btn-ghost" data-close-modal="modalAnggota">Batal</button>' +
        '<button type="submit" class="btn btn-primary">Simpan Admin</button>' +
      '</div>';
    bukaModal('modalAnggota');
    form.onsubmit = function (e) {
      e.preventDefault();
      T('admin.save', {
        ID_Admin: a.ID_Admin || '',
        Nama_Admin: document.getElementById('admNama').value,
        Peran: document.getElementById('admPeran').value,
        Cabang_Trah: document.getElementById('admCabang').value,
        PIN: document.getElementById('admPin').value,
        Status_Aktif: document.getElementById('admStatus').value
      }, { sesudah: [['admin.list', {}]] })
        .then(function (r) {
          toast(r.message + (isEdit ? '' : ' ID: ' + r.id), 'ok');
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
    var me = boot.me || Sesi.me || { role: 'Preview', nama: 'Mode Preview' };
    Sesi.me = me;
    var isAdmin = me.role === 'Super_Admin' || me.role === 'Admin_Cabang';

    document.getElementById('userRoleLabel').textContent = formatPeran(me.role);
    document.getElementById('userAvatarInitial').textContent = isAdmin ? (formatPeran(me.role)[0].toUpperCase()) : 'P';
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
    Router.renderAktif(false);
    Data.prefetch([['tree.getData', {}]]);
  }

  win.onSesiBerakhir = function (pesan) {
    terapkanBoot({ me: { role: 'Preview', nama: 'Mode Preview' }, pendingCount: 0 });
    Router.pergi('pohon');
    if (pesan) toast(pesan, 'warn');
  };

  document.addEventListener('DOMContentLoaded', function () {
    API.hangatkan('boot');

    document.addEventListener('click', function (e) {
      var closeBtn = e.target.closest('[data-close-modal]');
      if (closeBtn) tutupModal(closeBtn.getAttribute('data-close-modal'));
    });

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
        toast('Berhasil masuk sebagai ' + formatPeran(res.data.me.role), 'ok');
        masukKeAplikasi();
      }).catch(function (err) { errEl.textContent = err.message; });
    };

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
        return '<div class="search-hit" data-hit-id="' + a.ID_Anggota + '"><strong>' + escapeHtml(a.Nama_Lengkap) + '</strong><span style="color:#5F685D;font-size:12.5px;">' + escapeHtml(a.Cabang_Trah) + '</span></div>';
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

    document.getElementById('btnSegarkanData').onclick = function () {
      Q('tree.getData', { _fresh: true }, { paksa: true }).then(function () {
        toast('Data terbaru berhasil dimuat.', 'ok');
        Router.muatUlang();
      });
    };
    document.getElementById('btnMenuMobile').onclick = function () {
      document.getElementById('sidebar').classList.toggle('open');
      document.getElementById('sidebarBackdrop').classList.toggle('hidden');
    };
    document.getElementById('sidebarBackdrop').onclick = function () {
      document.getElementById('sidebar').classList.remove('open');
      this.classList.add('hidden');
    };
    document.getElementById('btnKeluar').onclick = function () {
      Sesi.hapus();
      win.onSesiBerakhir('Keluar dari Mode Admin.');
    };

    if (Sesi.pulihkan()) {
      var bootLama = Sesi.bootTersimpan();
      if (bootLama) {
        terapkanBoot(bootLama);
        Data.pulihkanSesi();
        masukKeAplikasi();
        API.panggil('auth.boot', {}, { diam: true }).then(terapkanBoot).catch(function () { });
      } else {
        masukKeAplikasi();
      }
    } else {
      terapkanBoot({ me: { role: 'Preview', nama: 'Mode Preview' }, pendingCount: 0 });
      masukKeAplikasi();
    }
  });
})(window);
