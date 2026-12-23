# Life as Duburi 3.0

![Two crew members let Duburi 4.5 go at the edge of the pool; the judge and a swimmer watch](screenshots/opening.jpg)

An underwater robotics game by **Team BRACU Duburi**. Fly **Duburi 4.5** or **Dubomini 2.0**
through a full RoboSub course in an indoor swimming pool: gate, slalom, bin, torpedoes, octagon,
and home again. One to four players on one screen, with keyboards, gamepads or the autopilot.

There is no game engine. It is plain JavaScript and WebGL2, with [three.js](https://threejs.org)
for the drawing.

## Play

* **Download:** get [`dist/life-as-duburi-3.html`](dist/life-as-duburi-3.html) (64 MB, one file) and
  open it in Chrome, Edge or Firefox. It needs no internet and no installation.
* **On the web:** in the repository's **Settings > Pages**, choose *Deploy from a branch*, branch
  `main`, folder `/docs`. The game is then at `https://<user>.github.io/<repository>/`.

Graphics acceleration must be on in the browser (Chrome: Settings > System). On a laptop with two
graphics cards, give the browser the fast one: Windows Settings > System > Display > Graphics >
Chrome > High performance. The Settings screen shows which card is in use.

| | Left keyboard | Right keyboard | Gamepad (PS / Xbox) |
|---|---|---|---|
| Forward, back | W S | ↑ ↓ | right stick |
| Turn | A D | ← → | left stick |
| Sideways | Q E | J L | right stick |
| Up, down | R F | I K | left stick, L2 R2 / LT RT |
| Drop marker | V | N | ✕ / A |
| Torpedo | B | M | ○ / B |
| Gripper | C | , | □ / X |
| Camera | 1 | 7 | △ / Y |
| End the run | 3 | 9 | PS / Guide |
| Pause | Tab or Esc | Backspace | Options / Menu |

Every key and button can be changed under **Controls**. **Quit** is on the title screen, in the pause
menu, on the results and in the opening. Leaving a match keeps the points of the run you were in.

## What is in it

* **The course** follows the RoboSub 2025 handbook: a 2.1 m deep pool, a 3 m × 1.5 m gate just below
  the surface, PVC slalom, 0.6 m torpedo board, 2.7 m octagon, pingers, coin flip and the
  handbook's points. The depth can also be set to 4 m or 7 m.
* **The vehicles** use the real weights and thruster positions, a 6-DOF model and measured T200
  thrust curves at 120 steps a second.
* **The opening** (30 s, 17 camera angles): the hall, a judge on his way round the pool, the team, a
  close look at the vehicle, two crew members on their knees who put it in the water by hand, a
  swimmer with mask and snorkel, and the judge's start signal. It is cut to its own piece of music:
  the vehicle hits the water on the beat where the whole orchestra comes in. Any key skips it; it can
  be switched off in the lobby.
* **The leaderboard** saves every finished run (name, vehicle, points, time, date) in your browser and
  marks the last run. The last and the best score are also on the scoreboard in the hall. The list
  belongs to one browser on one computer. A forfeited run is not saved.
* **Three times of day.** Day, evening and night.
* **Graphics** (Settings, on the title screen, in the lobby and in the pause menu): Auto, Performance,
  Balanced, UHD or MAX. All levels have the same reflections, light and glow; they differ in how many
  points and samples are drawn. Auto measures your graphics card while the pool fills and takes the
  best level that stays smooth. While you play, the picture is drawn a little smaller for a moment when
  the card falls behind, and pictures come evenly on 60, 120, 144 Hz and faster screens.
* **Controllers** join with any button: on the title screen, in the lobby, and also in the middle of a
  match, where the controller takes over from the keyboard. If the cable comes out, the match pauses.
  A small guide to the buttons can stay in the corner (Settings).

![The crew hold the vehicle while the judge writes on his run sheet](screenshots/team.jpg)

![The gate sign under water](screenshots/gate.jpg)

## Your own sounds and music

* **Thrusters.** The thruster sound is computed from the T200's motor and blade frequencies; it is not
  a recording. To use a recording of the real vehicle, replace `assets/sounds/thruster-700.mp3`,
  `-1300`, `-2000`, `-2700` and `-3400` (the numbers are RPM). Each file is 4.5 s long: 0.25 s
  lead-in, a 4 s loop, 0.25 s tail. Then run `npm run build`.
* **Music.** Replace `assets/sounds/music.mp3` and build. The opening lasts 30 s and the splash comes
  at 20 s. The time of every cut is in the list `shots` at the top of `src/cutscene.js`. What is left of
  the track after 30 s plays on into the match.

## Build and test

```sh
npm install
npm run build     # writes dist/life-as-duburi-3.html and docs/
npm test          # rules, scoring, autopilot, leaderboard
npm run e2e       # plays the built game in headless Chrome, with keys and with a simulated controller
                  # (set CHROME to the path of the browser)
```

| Folder | What it holds |
|---|---|
| `src/sim/` | physics, course, rules, scoring, autopilot |
| `src/render/` | water, pool, hall, people, vehicles, tasks, picture pipeline |
| `src/cutscene.js` | the opening |
| `src/scores.js`, `src/ui/board.js` | the leaderboard |
| `src/ui/` | menus, HUD, input, sound |
| `tools/` | scripts that made the textures, motion clips, sounds and music |
| `assets/` | pictures, sounds, people |

## Credits and licences

The game is under the [GPL-3.0](LICENSE), like versions 1 and 2. It also contains:

* [three.js](https://github.com/mrdoob/three.js), MIT.
* People and motion capture: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), MIT
  ([licence text](assets/people/LICENSE-Microsoft-Rocketbox.md)). The jerseys, the judge's shirt and the
  wetsuit were added here. The faces of these people are the library's own characters.
* Six people of the team (`assets/people/fig1` to `fig6`) are game figures supplied by the team. Their heads
  and arms were made with Tencent Hunyuan3D-2 and stay under the Tencent Hunyuan 3D 2.0 Community License,
  not the GPL; that licence does not cover the European Union, the United Kingdom and South Korea. Their
  clothes are Rocketbox models, recoloured and cut to each figure's size.
* The music was written for this game (`tools/make_music.py`). It is played with recordings from
  [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) and
  [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums), both CC0.
* The [Archivo](https://github.com/Omnibus-Type/Archivo) typeface, SIL Open Font License.
* The animal pictures on the tasks come from the RoboSub 2025 Team Handbook.
