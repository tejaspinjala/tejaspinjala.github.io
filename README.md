# tejaspinjala.github.io

My portfolio: <https://tejaspinjala.github.io/>. Static files, no framework, no build, no server.

- **The assistant** is a small neural network that runs in the browser. [`tools/train_ask.py`](tools/train_ask.py) trains it, [`assets/js/ask.js`](assets/js/ask.js) runs it, and a test checks that the two agree.
- **The mountain** is Three.js. [`tools/rider.py`](tools/rider.py) sculpts the snowboarder from distance fields.
- **The robot** folds into a tank using the joints and timing from the game it was made for.
- **`/hi/`** is my contact card, and **`/tap/`** puts it on an NFC tag.

```sh
python3 -m http.server     # then open http://localhost:8000
node --test tests/
```
