/**
 * kinship.js — Mesin Pelacak Hubungan Kekerabatan Indonesia & Jawa
 * Menghitung di sisi klien (0ms latensi server) berdasarkan:
 * - Leluhur bersama terdekat (LCA)
 * - Jalur pihak Ayah vs pihak Ibu
 * - Urutan_Anak & Tahun_Lahir_Perkiraan (Kakak/Adik, Pakde/Budhe vs Paklik/Bulik)
 */
(function (win) {
  function bangunPeta(anggota, pernikahan) {
    var map = {};
    anggota.forEach(function (a) { map[a.ID_Anggota] = a; });

    var pasangan = {};
    pernikahan.forEach(function (n) {
      if (!pasangan[n.ID_Suami]) pasangan[n.ID_Suami] = [];
      if (!pasangan[n.ID_Istri]) pasangan[n.ID_Istri] = [];
      pasangan[n.ID_Suami].push({ id: n.ID_Istri, info: n });
      pasangan[n.ID_Istri].push({ id: n.ID_Suami, info: n });
    });

    return { map: map, pasangan: pasangan };
  }

  function kumpulkanLeluhur(id, map) {
    var hasil = {}; // idLeluhur -> { dist, viaSisi: 'Ayah'|'Ibu'|'Diri', path: [] }
    var antrean = [{ id: id, dist: 0, viaSisi: 'Diri', path: [id] }];
    while (antrean.length) {
      var cur = antrean.shift();
      if (hasil[cur.id] !== undefined) continue;
      hasil[cur.id] = cur;
      var node = map[cur.id];
      if (!node) continue;
      if (node.ID_Ayah && map[node.ID_Ayah]) {
        antrean.push({
          id: node.ID_Ayah,
          dist: cur.dist + 1,
          viaSisi: cur.dist === 0 ? 'Ayah' : cur.viaSisi,
          path: cur.path.concat([node.ID_Ayah])
        });
      }
      if (node.ID_Ibu && map[node.ID_Ibu]) {
        antrean.push({
          id: node.ID_Ibu,
          dist: cur.dist + 1,
          viaSisi: cur.dist === 0 ? 'Ibu' : cur.viaSisi,
          path: cur.path.concat([node.ID_Ibu])
        });
      }
    }
    return hasil;
  }

  function lebihTua(a, b) {
    var ua = Number(a.Urutan_Anak || 0);
    var ub = Number(b.Urutan_Anak || 0);
    if (ua && ub && ua !== ub && a.ID_Ayah === b.ID_Ayah && a.ID_Ibu === b.ID_Ibu) {
      return ua < ub;
    }
    var ta = Number(a.Tahun_Lahir_Perkiraan || (a.Tanggal_Lahir ? String(a.Tanggal_Lahir).slice(0, 4) : 0));
    var tb = Number(b.Tahun_Lahir_Perkiraan || (b.Tanggal_Lahir ? String(b.Tanggal_Lahir).slice(0, 4) : 0));
    if (ta && tb && ta !== tb) return ta < tb;
    return null;
  }

  function sebutanLeluhur(dist, jk) {
    if (dist === 1) return jk === 'P' ? 'Ibu' : 'Ayah / Bapak';
    if (dist === 2) return jk === 'P' ? 'Nenek / Mbah Putri (Simbah)' : 'Kakek / Mbah Kakung (Simbah)';
    if (dist === 3) return 'Buyut';
    if (dist === 4) return 'Canggah';
    if (dist === 5) return 'Wareng';
    if (dist === 6) return 'Udheg-udheg';
    if (dist === 7) return 'Gantung Siwur';
    return 'Leluhur Generasi ke-' + dist;
  }

  function sebutanKeturunan(dist) {
    if (dist === 1) return 'Anak';
    if (dist === 2) return 'Cucu (Putu)';
    if (dist === 3) return 'Cicit (Buyut)';
    if (dist === 4) return 'Canggah';
    if (dist === 5) return 'Wareng';
    return 'Keturunan Generasi ke-' + dist;
  }

  function lacakHubungan(idA, idB, anggota, pernikahan) {
    var graf = bangunPeta(anggota, pernikahan);
    var map = graf.map;
    var orangA = map[idA];
    var orangB = map[idB];
    if (!orangA || !orangB) return null;

    if (idA === idB) {
      return {
        istilah: 'Orang yang Sama',
        detail: orangA.Nama_Lengkap + ' adalah diri sendiri.',
        sisi: '-',
        lca: orangA,
        jalur: [orangA]
      };
    }

    // Cek pasangan langsung
    var psA = graf.pasangan[idA] || [];
    for (var i = 0; i < psA.length; i++) {
      if (psA[i].id === idB) {
        var jkB = orangB.Jenis_Kelamin === 'P' ? 'Istri' : 'Suami';
        return {
          istilah: jkB + ' (Pasangan)',
          detail: orangB.Nama_Lengkap + ' adalah ' + jkB.toLowerCase() + ' dari ' + orangA.Nama_Lengkap + '.',
          sisi: 'Ikatan Pernikahan',
          lca: null,
          jalur: [orangA, orangB]
        };
      }
    }

    var lelA = kumpulkanLeluhur(idA, map);
    var lelB = kumpulkanLeluhur(idB, map);

    // Cari LCA dengan total jarak terkecil
    var lcaId = null;
    var minSum = 9999;
    Object.keys(lelA).forEach(function (k) {
      if (lelB[k]) {
        var total = lelA[k].dist + lelB[k].dist;
        if (total < minSum) {
          minSum = total;
          lcaId = k;
        }
      }
    });

    if (!lcaId) {
      return {
        istilah: 'Kerabat via Pernikahan / Cabang Berbeda',
        detail: 'Tidak ditemukan leluhur darah langsung yang sama di data saat ini (kemungkinan terhubung melalui pernikahan/besan).',
        sisi: 'Non-Darah Langsung',
        lca: null,
        jalur: [orangA, orangB]
      };
    }

    var dA = lelA[lcaId].dist;
    var dB = lelB[lcaId].dist;
    var sisiA = lelA[lcaId].viaSisi;
    var lcaNode = map[lcaId];
    var jalurIds = lelA[lcaId].path.slice().concat(lelB[lcaId].path.slice(0, -1).reverse());
    var jalur = jalurIds.map(function (id) { return map[id]; }).filter(Boolean);

    var istilah = '';
    var detail = '';
    var labelSisi = sisiA === 'Ayah' ? 'Pihak Ayah' : (sisiA === 'Ibu' ? 'Pihak Ibu' : 'Garis Langsung');

    // Kasus 1: B adalah leluhur langsung A (dB === 0)
    if (dB === 0) {
      istilah = sebutanLeluhur(dA, orangB.Jenis_Kelamin);
      detail = orangB.Nama_Lengkap + ' adalah ' + istilah + ' dari ' + orangA.Nama_Lengkap + (dA > 1 ? ' (' + labelSisi + ')' : '') + '.';
    }
    // Kasus 2: B adalah keturunan langsung A (dA === 0)
    else if (dA === 0) {
      istilah = sebutanKeturunan(dB);
      detail = orangB.Nama_Lengkap + ' adalah ' + istilah + ' dari ' + orangA.Nama_Lengkap + '.';
    }
    // Kasus 3: Saudara sekandung / tiri (dA === 1, dB === 1)
    else if (dA === 1 && dB === 1) {
      var tua = lebihTua(orangB, orangA);
      if (tua === true) {
        istilah = orangB.Jenis_Kelamin === 'P' ? 'Kakak Perempuan / Mbak / Yu' : 'Kakak Laki-laki / Mas / Kang';
      } else if (tua === false) {
        istilah = 'Adik (Dhik)';
      } else {
        istilah = 'Saudara Kandung / Sebapak-Seibu';
      }
      detail = orangB.Nama_Lengkap + ' adalah ' + istilah + ' dari ' + orangA.Nama_Lengkap + '.';
    }
    // Kasus 4: Paman / Bibi (dA === 2, dB === 1) -> B adalah saudara dari Ayah/Ibu A
    else if (dA === 2 && dB === 1) {
      var ortuId = lelA[lcaId].path[1];
      var ortu = map[ortuId];
      var bLebihTua = ortu ? lebihTua(orangB, ortu) : null;
      if (bLebihTua === true) {
        istilah = orangB.Jenis_Kelamin === 'P' ? 'Budhe (Bibi Lebih Tua)' : 'Pakde (Paman Lebih Tua)';
      } else if (bLebihTua === false) {
        istilah = orangB.Jenis_Kelamin === 'P' ? 'Bulik / Tante (Bibi Lebih Muda)' : 'Paklik / Om (Paman Lebih Muda)';
      } else {
        istilah = orangB.Jenis_Kelamin === 'P' ? 'Budhe / Bulik' : 'Pakde / Paklik';
      }
      detail = orangB.Nama_Lengkap + ' adalah ' + istilah + ' dari ' + orangA.Nama_Lengkap + ' (' + labelSisi + ').';
    }
    // Kasus 5: Keponakan (dA === 1, dB === 2)
    else if (dA === 1 && dB === 2) {
      istilah = 'Keponakan (Ponakan)';
      detail = orangB.Nama_Lengkap + ' adalah ' + istilah + ' dari ' + orangA.Nama_Lengkap + '.';
    }
    // Kasus 6: Sepupu Sekali / Misan (dA === 2, dB === 2)
    else if (dA === 2 && dB === 2) {
      var tuaSepupu = lebihTua(orangB, orangA);
      var pref = tuaSepupu === true ? 'Kakak ' : (tuaSepupu === false ? 'Adik ' : '');
      istilah = pref + 'Sepupu Sekali / Misan';
      detail = orangB.Nama_Lengkap + ' adalah ' + istilah + ' dari ' + orangA.Nama_Lengkap + ' (' + labelSisi + ').';
    }
    // Kasus 7: Sepupu Dua Kali / Mindhoan (dA === 3, dB === 3)
    else if (dA === 3 && dB === 3) {
      istilah = 'Sepupu Dua Kali / Mindhoan';
      detail = orangB.Nama_Lengkap + ' adalah ' + istilah + ' dari ' + orangA.Nama_Lengkap + ' (' + labelSisi + ').';
    }
    // Kasus 8: Mbah Pakde/Paklik atau Cucu Keponakan
    else if (dA > dB) {
      istilah = 'Kerabat Generasi Atas (' + sebutanLeluhur(dA - dB + 1, orangB.Jenis_Kelamin) + ' / Mbah dari jalur ' + labelSisi + ')';
      detail = 'Terhubung melalui leluhur bersama ' + lcaNode.Nama_Lengkap + ' (' + labelSisi + ').';
    } else {
      istilah = 'Kerabat Generasi Bawah (Keponakan / Cucu Trah ' + labelSisi + ')';
      detail = 'Terhubung melalui leluhur bersama ' + lcaNode.Nama_Lengkap + ' (' + labelSisi + ').';
    }

    return {
      istilah: istilah,
      detail: detail,
      sisi: labelSisi,
      lca: lcaNode,
      jalur: jalur
    };
  }

  win.Kinship = {
    lacakHubungan: lacakHubungan
  };
})(window);
