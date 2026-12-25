<p align="center">
  <img src="docs/banner.jpg" alt="A green toy truss bridge with one rusted strip, a stethoscope pressed against it, and a road sign reading Stethospan, finds the weak member by listening" width="100%">
</p>

# Stethospan

**Stethospan helps bridge inspectors decide where to look first: it listens to how a steel truss bridge vibrates, names the member that is losing steel, and works out how heavy a truck may still cross.**

[![Live demo](https://img.shields.io/badge/demo-stethospan.vercel.app-3f7f6c)](https://stethospan.vercel.app)
[![Demo video](https://img.shields.io/badge/video-2%20min-b5402a?logo=youtube&logoColor=white)](https://youtu.be/A_fM8KRHzbg)
[![React](https://img.shields.io/badge/React-19-20232a?logo=react)](https://react.dev)
[![Three.js](https://img.shields.io/badge/Three.js-0.188-000000?logo=threedotjs)](https://threejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-f5b800)](LICENSE)

- **[Live demo](https://stethospan.vercel.app)**: runs in the browser, no account, no install
- **[Demo video](https://youtu.be/A_fM8KRHzbg)** (2 min 5 s)
- **[Blind trial results](https://stethospan.vercel.app/#trials)**: how often it is right, and where it fails
- Built from scratch for the **Smart Infrastructure & Urban Innovation Challenge 2027** (Global Innovation League, Devpost), December 25 to 26, 2026
- Tracks: Infrastructure Monitoring & AI, Civil & Structural Engineering

Everything in this project is a simulation. No real bridge has been measured yet.

## The problem

On May 11, 2021, the Interstate 40 bridge between Memphis and Arkansas was closed because of a crack in a main steel member. The state's own report found that the crack had been [visible since at least 2016](https://www.equipmentworld.com/roadbuilding/article/15281467/ardot-faults-inspector-management-for-i40-bridge-closure). The same stretch had been inspected in 2016, 2017, 2019 and 2020. The first lanes [reopened on July 31](https://www.equipmentworld.com/roadbuilding/article/15066797/major-i40-bridge-in-memphis-reopens).

Bridges are mostly checked by eye. A [Federal Highway Administration study](https://www.fhwa.dot.gov/publications/research/nde/01105.cfm) found that routine inspections are unlikely to detect local defects such as cracks. The United States alone has [about 624,000 bridges](https://www.fhwa.dot.gov/bridge/nbi/no10/condition25.cfm), so nobody can spend a week on each one.

A bridge that loses steel becomes softer, and a softer bridge vibrates at slightly lower frequencies. The change is small. In the example below, a top member that lost 30% of its steel lowered the most affected frequency by about 1%. Stethospan reads that change and points an inspector at a member.

## What it does

You play the rust. Pick any member of the bridge, choose how much steel it has lost, and ask the app to find it. The diagnosis is only given the sensor recordings.

| Damage | Listen | Diagnose |
| --- | --- | --- |
| ![Panel for choosing a member and how much steel it has lost](docs/damage.jpg) | ![Sensors on the deck recording vibration, with one trace per sensor](docs/listen.jpg) | ![The damaged top chord marked Found it, with an 11 tonne weight limit](docs/result.jpg) |

1. Click a steel member, or let the app damage one at random without telling you which.
2. Set the steel loss between 15% and 80%, and use 14, 10 or 6 sensors.
3. Press "Listen to the bridge". Each sensor records eight and a half minutes of simulated traffic vibration, played back in a few seconds.
4. Read the suspects, each with a probability, and see them marked on the bridge.
5. Read the weight limit. If no safe margin is left, the sign says the bridge is closed.
6. Reveal the real damage and see whether it was right.

You can also change the truck weight and watch each member change colour as it gets closer to its safe limit. "Listen without damaging it" checks for false alarms.

## How it works

```mermaid
flowchart LR
  A[Frame model of the bridge] --> B[Simulated traffic vibration]
  H[Hidden damage] --> B
  B --> C[Noisy sensor recordings]
  C --> D[12 frequencies and shapes]
  D --> E[Compare with earlier visits]
  E --> F[Probability for 58 members]
  F --> G[Weight limit for the worst likely case]
```

The bridge is a 48 m steel road bridge with 102 members. It is modelled as a 3D frame, and the solver is written from scratch in TypeScript, with no engineering library. It runs in a Web Worker, so the page keeps moving while it calculates.

- [`src/engine/model.ts`](src/engine/model.ts): the frame model, member forces and natural vibrations
- [`src/engine/listen.ts`](src/engine/listen.ts): traffic, damping and sensor noise
- [`src/engine/identify.ts`](src/engine/identify.ts): turns recordings into 12 frequencies and shapes
- [`src/engine/diagnose.ts`](src/engine/diagnose.ts): scores 58 truss members at 18 levels of steel loss with Bayes' rule
- [`src/engine/rating.ts`](src/engine/rating.ts): the weight limit
- [`src/engine/worker.ts`](src/engine/worker.ts): one full examination, from hidden damage to posted limit

The diagnosis uses statistics and a physical model, not a trained neural network, so each answer can be traced back to a change in frequency or shape. It also has to cope with things it is not told: each member's stiffness differs from the drawing by about 3%, weather shifts every frequency by about 0.2%, and every sensor adds its own noise.

The weight limit follows the rating factor idea in the AASHTO Manual for Bridge Evaluation, simplified to axial force under one HS20 truck. It does not trust the first guess alone. It tests up to five likely suspects, adds 25 percentage points to each estimated steel loss, and posts the lowest limit.

## Results

I damaged one member at a time on 12 simulated bridges that were not used to tune the method: 348 damaged cases and 120 undamaged ones.

| Sensors | Noticed the damage | Named the right member first | Right member in first three | False alarms |
| --- | --- | --- | --- | --- |
| 14 | 324 of 348 (93%) | 304 of 348 (87%) | 344 of 348 (99%) | 0 of 120 |
| 10 | 321 of 348 (92%) | 301 of 348 (86%) | 342 of 348 (98%) | 0 of 120 |
| 6 | 302 of 348 (87%) | 283 of 348 (81%) | 337 of 348 (97%) | 0 of 120 |

"Named first" counts the top suspect even when the change was too small to raise an alarm. With 14 sensors, the damage was both noticed and named first in 285 of 348 cases.

![Side view of the truss. Most chords and end diagonals are dark, meaning damage is usually found. The middle verticals and one diagonal are pale.](docs/members.jpg)

Members that carry little force are hard to hear, because losing them barely changes how the bridge moves. The pale members above are where an inspector should still rely on their eyes. The [trials page](https://stethospan.vercel.app/#trials) breaks the results down by steel loss.

## What is real and what is simulated

| Part | Status |
| --- | --- |
| Force, vibration and weight limit calculations | Calculated live in the browser |
| Diagnosis | Runs live on each new recording |
| The bridge, its traffic and its sensors | Simulated |
| Recordings from earlier visits, and the table of expected changes | Simulated in advance and stored in `src/data` |
| Movement of the bridge on screen | Exaggerated so it can be seen |

## Why it could matter

The method needs accelerometers and a computer, not a lane closure for every check. The simulated sensors have noise of 0.2 milli-g, in the range of affordable chip-based sensors, and the results hold up well with 10 sensors instead of 14.

Finding one weak member early also saves steel. In the example above, replacing the member takes 0.7 t of steel, about 1.3 t of CO₂. Rebuilding the whole steel structure would take 51 t and about 99 t of CO₂, using the [worldsteel average](https://www.ajot.com/news/worldsteel-association-sustainability-indicators-report-2026) of 1.95 t per tonne of steel.

A weight limit is a middle step between doing nothing and closing a road, which matters where the next crossing is far away.

## Run it locally

Requires Node.js 22 or newer. No `.env` file, API key or database is needed.

```bash
git clone https://github.com/AIVIETNAM-AIO-felixdoit/stethospan.git
cd stethospan
npm ci
npm run dev
```

Open http://localhost:5173. To repeat the blind trials, run `npm run benchmark -- 1 2`. The first run simulates every recording and can take more than ten minutes.

## Tests

`npm test` runs 12 tests, and all pass. They compare member forces with a hand calculation (within 2 to 3%), the fast vibration update with the full solution (within 0.01%), and the signal processing with a known tone. They also check that losing steel never raises the weight limit, that the safety margin covers the errors seen in the trials, that an undamaged bridge is called undamaged, and that a weakened member is found from vibration alone.

`npm run build` type-checks the code and builds the site.

## Mistakes I fixed

**The weight limit trusted the first guess.** If the first suspect was wrong, the sign could be too generous. The limit now covers every likely suspect. I also raised the safety margin twice, from 10 to 20 to 25 points. The second time was after finding one trial with 10 sensors where the steel loss was estimated 23.7 points too low. A test now checks the margin against every trial where the right member was named.

**An undamaged bridge looked overloaded.** The top bracing turned red under a normal truck because I had made those members too thin. I gave them larger sections, then repeated the tuning and every trial, because the old results belonged to a different bridge.

**A correct model failed its own test.** The forces differed from my hand calculation by 3.3%. The hand calculation ignores bracing, which carries part of the load. The test now switches bracing off before comparing, and a second test checks that bracing relieves the main members slightly.

## Limitations

- **Only simulated data.** The recordings come from the same kind of model that the diagnosis uses. Real bridges will be harder.
- **It can be confidently wrong.** With 14 sensors, when it gave a suspect 90% or more, it was wrong in 10 of 230 cases. Neighbouring members that pass on the same force are the usual mix-up, so the app tells you to inspect both.
- **It needs earlier recordings** from when the bridge was in known condition.
- **One damaged member at a time.** It does not check joints, bracing, the deck or fatigue cracks. A crack like the one in Memphis is the reason for this project, not something it has been shown to find.
- **The weight limit is a screening number.** An engineer must confirm it before a sign goes up.

## What's next

1. Test the method on published recordings from a real truss bridge, such as [the tests in Japan](https://eprints.lib.hokudai.ac.jp/repo/huscap/all/54450/easec13-H-2-1.pdf) made before and after a diagonal was damaged.
2. Handle two damaged members at once.
3. Let an engineer enter the geometry of their own bridge.
4. Follow the weather with a temperature sensor instead of treating it as noise.

## Built with

- [React](https://react.dev), [Three.js](https://threejs.org), [React Three Fiber](https://github.com/pmndrs/react-three-fiber), [drei](https://github.com/pmndrs/drei), [Zustand](https://github.com/pmndrs/zustand), [Tailwind CSS](https://tailwindcss.com), [Vite](https://vite.dev) and [Vitest](https://vitest.dev), MIT licence
- [Barlow and Barlow Condensed](https://github.com/jpt/barlow) via Fontsource, SIL Open Font Licence
- The 3D bridge, trucks and valley are made in code. No model files were used.

The code is released under the [MIT licence](LICENSE).
