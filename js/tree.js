/**
 * tree.js — Renderer Bagan Pohon Keluarga Interaktif
 * Mendukung pan (geser), zoom, lipat/buka cabang (collapse/expand),
 * fokus ke anggota tertentu, dan fallback foto Drive -> inisial nama.
 */
(function (win) {
  function inisial(nama) {
    var parts = String(nama || '?').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function urlFotoAman(a) {
    if (a.ID_File_Foto) {
      return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(a.ID_File_Foto) + '&sz=w400';
    }
    return a.URL_Foto || '';
  }

  function buatAvatarHtml(a, sizeClass) {
    var url = urlFotoAman(a);
    var init = inisial(a.Nama_Lengkap);
    if (!url) {
      return '<div class="' + sizeClass + '">' + init + '</div>';
    }
    return '<div class="' + sizeClass + '"><img src="' + url + '" alt="' + escapeHtml(a.Nama_Lengkap) + '" loading="lazy" onerror="this.parentNode.textContent=\'' + init + '\'"></div>';
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  var TreeView = {
    scale: 1,
    x: 40,
    y: 20,
    collapsed: {},
    rootId: null,

    render: function (container, anggota, pernikahan, filterCabang, onSelectMember) {
      var self = this;
      var map = {};
      anggota.forEach(function (a) { map[a.ID_Anggota] = a; });

      // Filter anggota berdasarkan cabang jika dipilih
      var list = anggota;
      if (filterCabang && filterCabang !== 'ALL') {
        list = anggota.filter(function (a) { return a.Cabang_Trah === filterCabang; });
      }
      if (!list.length) {
        container.innerHTML = '<div style="padding:60px;text-align:center;color:#6B7264;">Belum ada data anggota pada cabang ini.</div>';
        return;
      }

      // Peta anak per orang tua
      var childrenByParent = {};
      list.forEach(function (a) {
        var key = a.ID_Ayah || a.ID_Ibu;
        if (key && map[key]) {
          if (!childrenByParent[key]) childrenByParent[key] = [];
          childrenByParent[key].push(a);
        }
      });
      Object.keys(childrenByParent).forEach(function (k) {
        childrenByParent[k].sort(function (a, b) {
          return (Number(a.Urutan_Anak) || 99) - (Number(b.Urutan_Anak) || 99);
        });
      });

      // Peta pasangan
      var spouseMap = {};
      pernikahan.forEach(function (n) {
        if (!spouseMap[n.ID_Suami]) spouseMap[n.ID_Suami] = [];
        if (!spouseMap[n.ID_Istri]) spouseMap[n.ID_Istri] = [];
        if (map[n.ID_Istri]) spouseMap[n.ID_Suami].push({ person: map[n.ID_Istri], nikah: n });
        if (map[n.ID_Suami]) spouseMap[n.ID_Istri].push({ person: map[n.ID_Suami], nikah: n });
      });

      // Tentukan akar pohon (rootId atau anggota Garis_Utama tanpa orang tua)
      var roots = [];
      if (this.rootId && map[this.rootId]) {
        roots = [map[this.rootId]];
      } else {
        roots = list.filter(function (a) {
          return (!a.ID_Ayah || !map[a.ID_Ayah]) && (!a.ID_Ibu || !map[a.ID_Ibu]) && a.Status_Garis !== 'Menantu';
        });
        if (!roots.length) roots = [list[0]];
      }

      var visited = {};
      function buildNodeHtml(person, roleLabel) {
        if (!person || visited[person.ID_Anggota]) return '';
        visited[person.ID_Anggota] = true;

        var spouses = (spouseMap[person.ID_Anggota] || []).filter(function (s) { return !visited[s.person.ID_Anggota]; });
        spouses.forEach(function (s) { visited[s.person.ID_Anggota] = true; });

        // Gabungkan anak dari person atau pasangannya
        var anak = (childrenByParent[person.ID_Anggota] || []).slice();
        spouses.forEach(function (s) {
          (childrenByParent[s.person.ID_Anggota] || []).forEach(function (c) {
            if (anak.indexOf(c) === -1) anak.push(c);
          });
        });

        var isCollapsed = !!self.collapsed[person.ID_Anggota];
        var subRole = roleLabel || (person.Urutan_Anak ? 'Anak ke-' + person.Urutan_Anak : 'Sesepuh');
        if (person.Status_Hidup === 'Wafat') subRole += ' • Wafat';

        var html = '<li class="tree-li">';
        html += '<div class="tree-couple">';
        html += cardHtml(person, subRole, false);

        if (spouses.length) {
          var sp = spouses[0];
          var thnNikah = sp.nikah.Tanggal_Nikah ? String(sp.nikah.Tanggal_Nikah).slice(0, 4) : '';
          html += '<div class="marriage-badge" title="Ikatan Pernikahan">' +
            '<svg class="svg-ico" viewBox="0 0 28 16" width="24" height="14" fill="none" stroke="#C89B4B" stroke-width="1.8"><circle cx="10" cy="8" r="5.5"/><circle cx="18" cy="8" r="5.5"/></svg>' +
            (thnNikah ? '<span>' + escapeHtml(thnNikah) + '</span>' : '') + '</div>';
          html += cardHtml(sp.person, sp.person.Jenis_Kelamin === 'P' ? 'Istri' : 'Suami', true);
        }
        html += '</div>';

        if (anak.length) {
          html += '<button type="button" class="btn-collapse" data-toggle-node="' + person.ID_Anggota + '">';
          html += isCollapsed ? ('+ ' + anak.length + ' Anak') : '− Tutup Cabang';
          html += '</button>';

          if (!isCollapsed) {
            html += '<div class="tree-connector-v"></div>';
            html += '<ul class="tree-ul">';
            anak.forEach(function (child) {
              html += buildNodeHtml(child, 'Anak ke-' + (child.Urutan_Anak || '?'));
            });
            html += '</ul>';
          }
        }
        html += '</li>';
        return html;
      }

      function cardHtml(p, sub, isSpouse) {
        var cls = 'node-card' + (isSpouse || p.Status_Garis === 'Menantu' ? ' menantu' : '') + (p.Status_Hidup === 'Wafat' ? ' wafat' : '');
        return '<div class="' + cls + '" data-member-id="' + p.ID_Anggota + '">' +
          buatAvatarHtml(p, 'node-photo') +
          '<div class="node-info">' +
          '<div class="node-name" title="' + escapeHtml(p.Nama_Lengkap) + '">' + escapeHtml(p.Nama_Lengkap) + '</div>' +
          '<div class="node-role">' + escapeHtml(sub) + '</div>' +
          '<span class="node-pill">' + escapeHtml(p.Cabang_Trah || 'Utama') + '</span>' +
          '</div></div>';
      }

      var treeHtml = '<ul class="tree-ul">' + roots.map(function (r) { return buildNodeHtml(r, 'Akar Trah'); }).join('') + '</ul>';
      container.innerHTML = treeHtml;
      this.applyTransform(container);

      // Delegasi klik kartu & tombol collapse
      container.onclick = function (e) {
        var toggleBtn = e.target.closest('[data-toggle-node]');
        if (toggleBtn) {
          var nid = toggleBtn.getAttribute('data-toggle-node');
          self.collapsed[nid] = !self.collapsed[nid];
          self.render(container, anggota, pernikahan, filterCabang, onSelectMember);
          return;
        }
        var card = e.target.closest('[data-member-id]');
        if (card && onSelectMember) {
          onSelectMember(card.getAttribute('data-member-id'));
        }
      };
    },

    applyTransform: function (stageEl) {
      if (!stageEl) return;
      stageEl.style.transform = 'translate(' + this.x + 'px, ' + this.y + 'px) scale(' + this.scale + ')';
      var zoomLbl = document.getElementById('zoomPctLabel');
      if (zoomLbl) zoomLbl.textContent = Math.round(this.scale * 100) + '%';
    },

    fitCenter: function (viewportEl, stageEl) {
      if (!viewportEl || !stageEl) return;
      this.scale = 1;
      var vw = viewportEl.clientWidth || 600;
      var sw = stageEl.scrollWidth || 400;
      this.x = Math.max(20, Math.round((vw - sw) / 2));
      this.y = 18;
      this.applyTransform(stageEl);
    },

    bindPanZoom: function (viewportEl, stageEl) {
      var self = this;
      var dragging = false, startX = 0, startY = 0;

      viewportEl.onmousedown = function (e) {
        if (e.target.closest('.node-card') || e.target.closest('.btn-collapse')) return;
        dragging = true;
        startX = e.clientX - self.x;
        startY = e.clientY - self.y;
      };
      win.onmousemove = function (e) {
        if (!dragging) return;
        self.x = e.clientX - startX;
        self.y = e.clientY - startY;
        self.applyTransform(stageEl);
      };
      win.onmouseup = function () { dragging = false; };

      // Touch pan untuk HP
      viewportEl.ontouchstart = function (e) {
        if (e.touches.length !== 1 || e.target.closest('.node-card') || e.target.closest('.btn-collapse')) return;
        dragging = true;
        startX = e.touches[0].clientX - self.x;
        startY = e.touches[0].clientY - self.y;
      };
      viewportEl.ontouchmove = function (e) {
        if (!dragging || e.touches.length !== 1) return;
        self.x = e.touches[0].clientX - startX;
        self.y = e.touches[0].clientY - startY;
        self.applyTransform(stageEl);
      };
      viewportEl.ontouchend = function () { dragging = false; };
    }
  };

  win.TreeView = TreeView;
  win.buatAvatarHtml = buatAvatarHtml;
  win.escapeHtml = escapeHtml;
})(window);
