# tejaspinjala.github.io

My portfolio: <https://tejaspinjala.github.io/>. Static files, no framework, no build, no server.

- **The assistant** is a small neural network that runs in the browser. [`tools/train_ask.py`](tools/train_ask.py) trains it, [`assets/js/ask.js`](assets/js/ask.js) runs it, and a test checks that the two agree.
- **The ride** is Three.js and follows one circle: the sun, a cricket ball, a barbell plate, the moon. [`scene.js`](assets/js/scene.js) has the mountain and the timeline, [`rider.js`](assets/js/rider.js) me on the board, the bat and the ball, [`gym.js`](assets/js/gym.js) the gym.
- **I** was sculpted from measurements of a photo by [`tools/me.py`](tools/me.py), slimmed in Blender by [`tools/me_bake.py`](tools/me_bake.py) and packed by [`tools/me_pack.py`](tools/me_pack.py). Hands and feet are placed, and the elbows and knees are solved.
- **The robot** folds into a tank using the joints and timing from the game it was made for.
- **`/hi/`** is my contact card, and **`/tap/`** puts it on an NFC tag.

```sh
python3 -m http.server     # then open http://localhost:8000
node --test tests/
```
