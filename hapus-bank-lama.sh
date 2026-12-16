#!/bin/sh
# Hapus sisa bank soal lama + AI worker di cabang rombak-bank-pohon.
# Jalankan dari folder repo tts-live-v2, dengan file Daftar_Hapus_Bank_Lama.txt
# di folder yang sama.
set -e
git fetch origin
git checkout rombak-bank-pohon
git pull origin rombak-bank-pohon
xargs -a Daftar_Hapus_Bank_Lama.txt git rm -f --ignore-unmatch --
git commit -m "Hapus bank soal lama dan AI worker" || echo "Tidak ada perubahan untuk di-commit"
git push origin rombak-bank-pohon
echo "Selesai. Bank lama dan AI worker sudah terhapus di cabang rombak-bank-pohon."
