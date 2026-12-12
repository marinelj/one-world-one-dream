#!/bin/bash
# usage: make_sbs.sh <dir with seg1-edge.mp4 seg2-fall.mp4 seg3-wave.mp4> <old clip> <outdir>
set -euo pipefail
SEG="$1"; OLD="$2"; OUT="$3"; mkdir -p "$OUT"
F=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf
norm() { # normalise one segment to 854x480 24fps stereo 48k
  local in="$1" out="$2"
  if ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$in" | grep -q .; then
    ffmpeg -y -v error -i "$in" -vf "scale=854:480:force_original_aspect_ratio=decrease,pad=854:480:(ow-iw)/2:(oh-ih)/2,fps=24,setsar=1" -c:v libx264 -crf 18 -preset medium -c:a aac -ar 48000 -ac 2 "$out"
  else
    ffmpeg -y -v error -i "$in" -f lavfi -i anullsrc=r=48000:cl=stereo -shortest -vf "scale=854:480:force_original_aspect_ratio=decrease,pad=854:480:(ow-iw)/2:(oh-ih)/2,fps=24,setsar=1" -c:v libx264 -crf 18 -preset medium -c:a aac -ar 48000 -ac 2 "$out"
  fi
}
for s in seg1-edge seg2-fall seg3-wave; do norm "$SEG/$s.mp4" "$OUT/n-$s.mp4"; done
ffmpeg -y -v error -i "$OUT/n-seg1-edge.mp4" -i "$OUT/n-seg2-fall.mp4" -i "$OUT/n-seg3-wave.mp4" \
  -filter_complex "[0:v][0:a][1:v][1:a][2:v][2:a]concat=n=3:v=1:a=1[v][a]" -map "[v]" -map "[a]" \
  -c:v libx264 -crf 18 -preset medium -c:a aac -movflags +faststart "$OUT/cliff-wave-banana-start.mp4"
rm -f "$OUT"/n-*.mp4
NEW="$OUT/cliff-wave-banana-start.mp4"
lab="fontfile=$F:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=8:x=12:y=12"
ffmpeg -y -v error -i "$OLD" -i "$NEW" -filter_complex \
 "[0:v]scale=854:480,fps=24,setsar=1,drawtext=$lab:text='Old\: text only (720P)'[l];[1:v]scale=854:480,fps=24,setsar=1,drawtext=$lab:text='New\: Banana 3 start frames (480P)'[r];[l][r]hstack=inputs=2[v]" \
 -map "[v]" -map 1:a -c:v libx264 -crf 20 -preset medium -c:a aac -shortest -movflags +faststart "$OUT/side-by-side-new-sound.mp4"
# frame sheet: old (top) vs new (bottom) at 5 moments
TS="2 5.5 9 14 18.5"; i=0
for t in $TS; do
  ffmpeg -y -v error -ss $t -i "$OLD" -frames:v 1 -vf "scale=480:270,drawtext=fontfile=$F:fontsize=16:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=4:x=6:y=6:text='old  ${t}s'" "$OUT/o$i.png"
  ffmpeg -y -v error -ss $t -i "$NEW" -frames:v 1 -vf "scale=480:270,drawtext=fontfile=$F:fontsize=16:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=4:x=6:y=6:text='new  ${t}s'" "$OUT/n$i.png"
  i=$((i+1))
done
ffmpeg -y -v error -i "$OUT/o0.png" -i "$OUT/o1.png" -i "$OUT/o2.png" -i "$OUT/o3.png" -i "$OUT/o4.png" \
  -i "$OUT/n0.png" -i "$OUT/n1.png" -i "$OUT/n2.png" -i "$OUT/n3.png" -i "$OUT/n4.png" -filter_complex \
  "[0][1][2][3][4]hstack=5[t];[5][6][7][8][9]hstack=5[b];[t][b]vstack=2" -q:v 3 "$OUT/old-vs-new-frames.jpg"
rm -f "$OUT"/o?.png "$OUT"/n?.png
ls -la "$OUT"
