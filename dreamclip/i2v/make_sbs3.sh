#!/bin/bash
# usage: make_sbs3.sh <old clip> <first test clip> <fix clip> <outdir>
# 3 columns (old | first test | fix) with the fix's sound, plus a 3-row frame sheet.
set -euo pipefail
OLD="$1"; T1="$2"; FIX="$3"; OUT="$4"; mkdir -p "$OUT"
F=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf
lab="fontfile=$F:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=6:x=10:y=10"
ffmpeg -y -v error -i "$OLD" -i "$T1" -i "$FIX" -filter_complex \
 "[0:v]scale=640:360,fps=24,setsar=1,drawtext=$lab:text='Old\: text only'[a];[1:v]scale=640:360,fps=24,setsar=1,drawtext=$lab:text='Test 1\: start frames'[b];[2:v]scale=640:360,fps=24,setsar=1,drawtext=$lab:text='Fix\: stronger motion'[c];[a][b][c]hstack=inputs=3[v]" \
 -map "[v]" -map 2:a -c:v libx264 -crf 20 -preset medium -c:a aac -shortest -movflags +faststart "$OUT/side-by-side-3-fix-sound.mp4"
TS="2 4.5 6 9 14 18.5"
rows=()
for src in OLD T1 FIX; do
  i=0; ins=()
  for t in $TS; do
    ffmpeg -y -v error -ss $t -i "${!src}" -frames:v 1 -vf "scale=400:225,drawtext=fontfile=$F:fontsize=15:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=4:x=6:y=6:text='$src ${t}s'" "$OUT/f-$src-$i.png"
    ins+=(-i "$OUT/f-$src-$i.png"); i=$((i+1))
  done
  ffmpeg -y -v error "${ins[@]}" -filter_complex "hstack=inputs=6" "$OUT/row-$src.png"
  rows+=(-i "$OUT/row-$src.png")
done
ffmpeg -y -v error "${rows[@]}" -filter_complex "vstack=inputs=3" -q:v 3 "$OUT/old-test1-fix-frames.jpg"
rm -f "$OUT"/f-*.png "$OUT"/row-*.png
ls -la "$OUT"
