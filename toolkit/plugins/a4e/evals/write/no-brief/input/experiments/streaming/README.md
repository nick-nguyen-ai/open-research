# Time to first token with streaming

`measure.py` sends the same short question to the model a number of times with streaming on and writes the median
time from sending the request to the first streamed text to the file given with `--out`.

    python measure.py --requests 20 --out results/ttft.json
