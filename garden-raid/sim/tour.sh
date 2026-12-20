#!/bin/bash
# usage: tour.sh '<extra json fields>' players games_per_proc
X="$1"; NP=${2:-4}; G=${3:-200}
mk(){ echo "\"$1\":{\"send\":0.3,\"pay\":\"mix\",\"comp\":0,\"kinds\":$2}"; }
B="\"BOTS\":{$(mk gn '["gnome"]'),$(mk sp '["spr"]'),$(mk hv '["hive"]'),$(mk fl '["fly"]'),$(mk ho '["hose"]'),$(mk pe '["pepper"]'),$(mk gs '["gnome","scare"]'),$(mk m7 '["gnome","hive","spr","fly","scare","hose","pepper"]')}"
M='"mix":["gn","sp","hv","fl","ho","pe","gs","m7"]'
for s in 1 2 3 4; do node $(dirname "$0")/sim.js $G $NP "{$B,$M,\"seed\":$((s*7919))${X:+,$X}}" > /tmp/tour$s.txt & done; wait
python3 - <<'PY'
import re,collections
w=collections.Counter();n=collections.Counter();rounds=[]
for s in range(1,5):
  for l in open(f'/tmp/tour{s}.txt'):
    m=re.match(r'(\w+)\s+win rate (\d+)% of fair share \(seats (\d+)\)',l)
    if m: w[m[1]]+=int(m[2])*int(m[3]);n[m[1]]+=int(m[3])
    m=re.search(r'avg rounds ([\d.]+), games ending early (\d+)',l)
    if m: rounds.append((float(m[1]),int(m[2])))
print('  '.join(f'{k} {w[k]/n[k]:.0f}%' for k in n), '| avg rounds',sum(r for r,_ in rounds)/4,'early',sum(e for _,e in rounds))
PY
