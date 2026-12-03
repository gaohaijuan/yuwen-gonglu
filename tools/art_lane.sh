#!/usr/bin/env bash
# usage: winter_lane.sh name:ref name:ref ...   (stops at the first failure)
cd /home/dev/orca/projects/末日求生
for job in "$@"; do
  n="${job%%:*}"; r="${job#*:}"
  out=$(tools/art_gen.sh "$n" "$r"); echo "$out"
  case "$out" in *"ART_GEN OK"*|*"ART_GEN SKIP"*) ;; *) echo "LANE STOP at $n"; exit 1;; esac
done
echo LANE DONE
