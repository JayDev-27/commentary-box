// Run with: node tests/reps.test.mjs
// On a Mac without Node, see the README.
import { COUNTING, rigPoints } from '../app/static/counting.js';
import { PullupCounter, RunCounter, SkipCounter, pullupFrame, runFrame, skipFrame } from '../app/static/drills.js';
import { EXERCISES, exerciseOf, JackCounter, jackFrame, LungeCounter, lungeFrame, simulatorCounter, PushupCounter, pushupFrame, SquatCounter, angleAt, kneeAngle } from '../app/static/reps.js';

let failed = 0;
const say = globalThis.console?.log ?? globalThis.print;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  say(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${JSON.stringify(actual)}, wanted ${JSON.stringify(expected)}`}`);
}

// Move smoothly through the given knee angles, 30 frames a second.
function perform(angles, msPerMove = 700, counter = new SquatCounter()) {
  const events = [];
  let now = 0;
  const frame = 1000 / 30;
  for (let i = 1; i < angles.length; i++) {
    for (let t = 0; t < msPerMove; t += frame) {
      const angle = angles[i - 1] + (angles[i] - angles[i - 1]) * (t / msPerMove);
      const event = counter.update(angle, (now += frame), .45);
      if (event) events.push(event);
    }
    for (let k = 0; k < 6; k++) {
      const event = counter.update(angles[i], (now += frame), .45);
      if (event) events.push(event);
    }
  }
  return { events, count: counter.count };
}

check('three full squats', perform([175, 85, 175, 85, 175, 85, 175]).count, 3);
check('shallow squat is not a rep', perform([175, 125, 175]), { events: ['shallow'], count: 0 });
check('small knee movement is ignored', perform([175, 145, 175]), { events: [], count: 0 });
check('starting at the bottom does not count', perform([85, 175]).count, 0);
check('starting at the bottom, then one squat', perform([85, 175, 85, 175]).count, 1);
check('bouncing at the bottom is one rep', perform([175, 85, 120, 85, 175]).count, 1);
check('jitter faster than a squat is ignored', perform([175, 60, 175], 60).count, 0);

const measured = new SquatCounter();
perform([175, 85, 175, 125, 175], 700, measured);
check('each try is measured', measured.squats.map(s => [Math.round(s.angle), s.counted]), [[85, true], [125, false]]);
check('and timed', measured.squats.map(s => s.seconds > 0.6 && s.seconds < 2), [true, true]);

const lost = new SquatCounter();
perform([175, 85], 700, lost);
check('no person gives no event', lost.update(null, 5000), null);
check('squat still counts after a brief dropout', perform([85, 175], 700, Object.assign(lost, { leftStandingAt: -5000 })).count, 1);

const p = (x, y, visibility = 1) => ({ x, y, z: 0, visibility });
check('right angle', Math.round(angleAt(p(0, 1), p(0, 0), p(1, 0))), 90);
const body = [];
[body[23], body[25], body[27]] = [p(0, 0), p(0, 1), p(0, 2)];
[body[24], body[26], body[28]] = [p(0, 0), p(0, 1), p(1, 1, 0.1)];
check('hidden leg is ignored', Math.round(kneeAngle(body)), 180);
check('no legs visible', kneeAngle([]), null);
check('no landmarks', kneeAngle(undefined), null);

// A high plank and bent elbows, using MediaPipe's downward-positive y axis.
function plank(degrees, side = 0) {
  const points = [];
  const half = degrees * Math.PI / 360;
  const y = -.6 * Math.sin(half);
  const arm = [p(0, y), p(.3 * Math.cos(half), y / 2), p(0, 0)];
  const leg = [p(.55, y * .6), p(.95, y * .3), p(1.35, 0)];
  [11,13,15,23,25,27].forEach((index, i) => { points[index + side] = [...arm, ...leg][i]; });
  return points;
}
for (const side of [0,1]) {
  const angles = [175,85,175,120,175,90,175].map(a => pushupFrame(plank(a, side)).angle);
  check('push-ups on side ' + side, perform(angles,700,new PushupCounter()),
    { events: ['rep','shallow','rep'], count: 2 });
}
check('no push-up from bottom start', perform([80,175],700,new PushupCounter()).count, 0);
check('no push-up without extension', perform([175,80,145],700,new PushupCounter()).count, 0);
check('no push-up from a quick flick', perform([175,80,175],100,new PushupCounter()).count, 0);
const hidden = plank(175);
hidden[15].visibility = .1;
check('hidden wrist',pushupFrame(hidden).angle,null);
const upright = plank(175);
upright[27] = p(0,1);
check('standing arm bends ignored', pushupFrame(upright).angle,null);
const sag = plank(90);
sag[23] = p(.55,.25);
check('bent plank ignored',pushupFrame(sag).angle,null);
check('no push-up landmarks',pushupFrame().angle,null);
// Real push-ups filmed from above: the hands look lower than the feet. With the hands on a bench, they look higher.
const tilted = (points, degrees) => points.map(q => {
  const t = degrees * Math.PI / 180;
  return { ...q, x: q.x * Math.cos(t) + q.y * Math.sin(t), y: q.y * Math.cos(t) - q.x * Math.sin(t) };
});
check('push-ups count when the camera looks down', perform([175,85,175,90,175]
  .map(a => pushupFrame(tilted(plank(a), 18)).angle), 700, new PushupCounter()).count, 2);
check('hands on a bench ignored', pushupFrame(tilted(plank(175), -18)).angle, null);
const pushLost = new PushupCounter();
for (let i=0; i<30; i++) pushLost.update(i < 5 ? 175 : 80, i*40, .45);
pushLost.update(null,1800);
for (let i=0; i<10; i++) pushLost.update(175, 1900+i*40, .45);
check('tracking loss discards the unfinished push-up',pushLost.count,0);

for (const pushup of [false, true]) {
  const simulated = simulatorCounter(pushup);
  const events = [];
  let stamp = 0;
  for (const bottom of [70, 118, 70]) {
    for (const angle of [174, 165, 145, 130, bottom, bottom, bottom, 130, 145, 165, 174, NaN]) {
      const event = simulated.update(angle, stamp += 100, .45);
      if (event) events.push(event);
    }
  }
  check('3D ' + (pushup ? 'push-ups' : 'squats') + ' recover from invalid frames',
    [events, simulated.count], [['rep', 'shallow', 'rep'], 2]);
}

// Identical elbow bends, different heights: a vertical forearm brings
// the shoulder down while a diagonal forearm can leave the torso high.
function lowPlank(side) {
  const points = plank(90, side);
  points[11+side] = p(0,-.3);
  points[13+side] = p(.3,-.3);
  points[15+side] = p(.3,0);
  points[23+side] = p(.55,-.18);
  points[25+side] = p(.95,-.09);
  return points;
}
for (const side of [0,1]) {
  const top = pushupFrame(plank(175, side));
  const high = pushupFrame(plank(90, side));
  const low = pushupFrame(lowPlank(side));
  check('chest clearance distinguishes equal bends ' + side,
    [Math.round(high.angle),Math.round(low.angle),high.clearance > .5,low.clearance <= .5],
    [90,90,true,true]);
  for (const simulated of [false,true]) {
    const counter = new PushupCounter(simulated);
    const events = [];
    let now = 0;
    const tooHigh = simulated ? high : { ...high, clearance: .8 }; // the camera is read less strictly
    for (const sample of [top,tooHigh,top,low,top,{...low,clearance:null},top,
                          {...top,clearance:.3},tooHigh,top]) {
      for (let i=0; i<12; i++) {
        const event = counter.update(sample.angle, now += 75, sample.clearance);
        if (event) events.push(event);
      }
    }
    check('same-frame chest and elbow depth, side ' + side + ', sim ' + simulated,
      events,['shallow','rep','shallow','shallow']);
  }
}

// What the detector saw of a 3D athlete doing full and half push-ups.
const seen = new PushupCounter(), calls = [];
let when = 0;
for (const [angle, chest] of [[83, .61], [142, .85], [96, .64], [129, .82]]) {
  for (const step of [0, 0, 0, .5, 1, 1, 1, .5, 0, 0, 0, 0]) {
    const event = seen.update(160 + (angle - 160) * step, when += 150, .89 + (chest - .89) * step);
    if (event) calls.push(event);
  }
}
check('full push-ups count on camera and half ones do not', [seen.count, calls.filter(c => c === 'rep').length], [2, 2]);

// Side view in metres. Swap the legs to exercise both lead sides.
function stride(front, bent) {
  const points = [];
  const lead = bent ? [p(0,-.52),p(.39,-.42),p(.39,0)] : [p(0,-.84),p(0,-.42),p(0,0)];
  const back = bent ? [p(0,-.52),p(0,-.12),p(-.4,-.1)] : lead;
  for (const side of [0,1]) (side === front ? lead : back).forEach((pt,j) => {
    points[23 + 2*j + side] = pt;
  });
  return points;
}
const standFrame = lungeFrame(stride(0,false));
const leftStep = lungeFrame(stride(0,true));
const rightStep = lungeFrame(stride(1,true));
const lunges = new LungeCounter();
let clockMs = 0;
function feedLunge(sample, frames = 1) {
  for (let i=0;i<frames;i++) lunges.update(sample, clockMs += 100);
}
feedLunge(leftStep,10);
feedLunge(standFrame);
check('bottom start is not a lunge',lunges.count,0);
feedLunge(leftStep,18);
check('holding low never scores',lunges.count,0);
feedLunge(standFrame,3);
feedLunge(rightStep,9);
feedLunge(standFrame);
check('each returned leg counts once',lunges.count,2);
feedLunge({...leftStep,deep:false},8);
feedLunge(standFrame);
check('partial lunge is logged as shallow',lunges.squats.at(-1).counted,false);
feedLunge(leftStep,8);
feedLunge(lungeFrame(null),5);
feedLunge(standFrame);
feedLunge(rightStep,2);
feedLunge(standFrame);
const together = stride(0,true);
together[28] = together[27];
feedLunge(lungeFrame(together),10);
feedLunge(standFrame);
check('lost tracking, fast dips and feet together do not score',lunges.count,2);

// Fully side-on, the near leg hides the far one while standing.
const behind = stride(0,false).map((pt,i) => i % 2 ? pt : { ...pt, visibility:.2 });
const sideOn = lungeFrame(behind);
check('one leg behind the other is still standing',[sideOn.valid,sideOn.upright],[true,true]);
feedLunge(sideOn,3);
feedLunge(lungeFrame(null),6);
feedLunge(leftStep,6);
feedLunge(sideOn);
check('side-on lunge counts though the legs overlap',lunges.count,3);
feedLunge(leftStep,4);
feedLunge({...leftStep,front:1-leftStep.front},2);
feedLunge(leftStep,2);
feedLunge(standFrame);
check('mixing up the legs for a moment keeps the rep',lunges.count,4);
const half = stride(0,true).map(pt => pt && { ...pt });
for (const i of [23,24]) half[i].y -= .12; // hips still high
check('high hips are not a full lunge',lungeFrame(half).deep,false);

// Front-facing landmarks in shoulder-width units.
function jackPoints(stage) {
  const points = [];
  const lift = stage === 1 ? .15 : 0;
  const put = (i,x,y) => { points[i] = {x,y:y-lift,z:0}; };
  put(0,0,-.5);
  for (const i of [0,1]) {
    const side = i ? -1 : 1;
    put(11+i,side*.5,0);
    put(13+i,side*[.5,1.2,.45][stage],[.7,0,-.7][stage]);
    put(15+i,side*[.5,1.9,.25][stage],[1.4,0,-1.4][stage]);
    put(23+i,side*.45,1.2);
    put(27+i,side*[.25,.6,1][stage],3);
  }
  return points;
}
const [ready, swing, high] = [0,1,2].map(stage => jackFrame(jackPoints(stage)));
function jackScore(frames, interval = 170) {
  const counter = new JackCounter();
  frames.forEach((frame,i) => counter.update(frame,i*interval));
  return counter.count;
}
const cycle = [ready,swing,high,swing,ready];
check('full jack counts once on return',jackScore([...cycle,ready]),1);
check('jack must close',jackScore(cycle.slice(0,-1)),0);
check('jack requires both sweeps',jackScore([ready,swing,high,high,ready]),0);
check('jack rejects stepping',jackScore([ready,{...swing,ankles:ready.ankles},high,swing,ready]),0);
check('jack rejects a missing return hop',jackScore([ready,swing,high,{...swing,hip:ready.hip},ready]),0);
check('jack rejects tracking gaps',jackScore(cycle,360),0);
check('jack rejects implausibly fast motion',jackScore(cycle,80),0);
const wideHands = jackPoints(2);
wideHands[15].x = .6;
check('hands must converge overhead',jackFrame(wideHands).open,false);
const bentArm = jackPoints(1);
bentArm[15].y += 1;
check('bent elbow invalidates jack',jackScore([ready,jackFrame(bentArm),swing,high,swing,ready]),0);
check('an elbow misread on the way up and again on the way down does not spoil a jack',jackScore([ready,swing,jackFrame(bentArm),high,swing,jackFrame(bentArm),ready],100),1);
check('one misread elbow does not spoil a jack',jackScore([ready,swing,jackFrame(bentArm),high,swing,ready],100),1);
const hiddenHand = jackPoints(2);
hiddenHand[16].visibility = 0;
check('both wrists must be visible',jackFrame(hiddenHand).valid,false);

// Every exercise reads the same body, whatever its counter needs.
const standing = { bones: { head: { at: {x:0,y:1.6,z:0} } }, joints: { knees: [] } };
for (const [side, x] of [['L', .2], ['R', -.2]]) {
  standing.bones['upperArm'+side] = { at: {x,y:1.4,z:0} };
  standing.bones['forearm'+side] = { at: {x,y:1.1,z:0} };
  standing.bones['hand'+side] = { at: {x,y:.8,z:0} };
  standing.joints.knees.push({ hip:{x:x/2,y:.9,z:0}, knee:{x:x/2,y:.5,z:0}, ankle:{x:x/2,y:.1,z:0} });
}
const stood = rigPoints(standing);
check('every exercise can be counted', Object.keys(COUNTING).join(), Object.keys(EXERCISES).join());
check('standing knees are straight', Math.round(COUNTING.squats.read(stood, stood, 1).angle), 180);
check('standing starts a lunge', COUNTING.lunges.read(stood, stood, 1).upright, true);
check('standing starts a jumping jack', COUNTING.jacks.read(stood, stood, 1).closed, true);
check('a move finds its exercise', exerciseOf('jack'), 'jacks');
check('an unknown move has none', exerciseOf('cartwheel'), undefined);

// Pull-ups, in the picture: y grows downwards, and the hands hold the bar at y = 0.
function hanging(up, nose = up - .22) { // up: height of the shoulders below the bar
  const points = [], bend = Math.sqrt(Math.max(0, .09 - (up / 2) ** 2)); // two upper-arm lengths of 0.3
  points[0] = { x: .5, y: nose };
  for (const i of [0, 1]) {
    const x = .5 + (i ? -.2 : .2);
    points[11+i] = { x, y: up };
    points[13+i] = { x: x + (i ? -bend : bend), y: up / 2 };
    points[15+i] = { x, y: 0 };
  }
  return pullupFrame(points);
}
function pull(heights, counter = new PullupCounter()) {
  const events = [];
  heights.forEach((up, n) => { const e = counter.update(hanging(up), n * 200); if (e) events.push(e); });
  return [counter.count, events.join()];
}
const dead = .6, over = .05;
check('chin over the bar counts once, back at the bottom', pull([dead, .5, .35, over, over, .35, .5, dead, dead]).join(), '1,rep');
check('shoulders level with the bar still count', pull([dead, .4, .15, -.02, -.02, .15, .4, dead]).join(), '1,rep');
check('one misplaced hand does not spoil a pull-up', (() => {
  const counter = new PullupCounter();
  [dead, .4, .2, over, over, over, .2, .4, dead].forEach((up, n) => {
    const f = hanging(up);
    counter.update(n === 4 ? { ...f, hands: { ...f.hands, x: f.hands.x + .5 } } : f, n * 180);
  });
  return counter.count;
})(), 1);
check('a single frame at the top is not enough', pull([dead, .5, .35, over, .35, .5, dead]).join(), '0,shallow');
check('holding at the top is not a rep yet', pull([dead, .4, over, over, over])[0], 0);
check('half a pull-up is called short', pull([dead, .5, .4, .4, .5, dead]).join(), '0,shallow');
check('the nose level with the bar is not enough', pull([dead, .5, .35, .22, .22, .35, .5, dead]).join(), '0,shallow');
check('hands below the shoulders are not on a bar', pull([-.6, -.4, -.2, -.4, -.6]).join(), '0,');
check('lifting the hands is a press, not a pull-up', (() => {
  const counter = new PullupCounter();
  [0, .3, .6, .3, 0].forEach((lift, n) => {
    const f = hanging(dead);
    counter.update({ ...f, hands: { ...f.hands, y: lift } }, n * 200);
  });
  return counter.count;
})(), 0);

// Skipping and running: shoulders at 0.2, hips at 0.5 (a torso of 0.3), feet on the ground at 0.9.
function onFeet({ jump = 0, left = 0, right = 0, dip = 0, hands = .5 } = {}) {
  const points = [];
  for (const i of [0, 1]) {
    points[11+i] = { x: .5 + (i ? -.08 : .08), y: .2 - jump + dip };
    points[15+i] = { x: .5 + (i ? -.2 : .2), y: hands - jump };
    points[23+i] = { x: .5 + (i ? -.06 : .06), y: .5 - jump + dip };
    points[27+i] = { x: .5 + (i ? -.06 : .06), y: .9 - jump - (i ? right : left) };
  }
  return points;
}
function tally(Counter, frame, moments, every = 70) {
  const counter = new Counter();
  moments.forEach((m, n) => counter.update(frame(onFeet(m)), n * every));
  return counter.count;
}
const hop = [{}, { jump: .03 }, { jump: .05 }, { jump: .03 }, {}, {}];
check('every hop counts', tally(SkipCounter, skipFrame, [...hop, ...hop, ...hop]), 3);
check('standing still is not skipping', tally(SkipCounter, skipFrame, Array(12).fill({})), 0);
check('stepping is not skipping', tally(SkipCounter, skipFrame, [{}, { left: .1 }, {}, { right: .1 }, {}]), 0);
check('bending the knees is not skipping', tally(SkipCounter, skipFrame, [{}, { dip: .05 }, {}, { dip: .05 }, {}]), 0);
check('hands overhead are not turning a rope', skipFrame(onFeet({ hands: .05 })).valid, false);
check('each foot counts when running', tally(RunCounter, runFrame, [{}, { left: .12 }, {}, { right: .12 }, {}, { left: .12 }, {}, { right: .12 }], 180), 4);
check('lifting one foot again and again is not running', tally(RunCounter, runFrame, [{}, { left: .12 }, {}, { left: .12 }, {}, { left: .12 }], 180), 1);
check('hopping is not running', tally(RunCounter, runFrame, [...hop, ...hop]), 0);
check('feet out of view give a hint', Boolean(runFrame(onFeet().slice(0, 25)).hint), true);

if (failed) throw new Error(`${failed} failed`);
say('all passed');
