export class RingBuffer {
    constructor(capacity) {
        this._capacity = capacity;
        this._values = [];
    }

    push(value) {
        this._values.push(value);
        if (this._values.length > this._capacity) {
            this._values.shift();
        }
    }

    toArray() {
        return this._values.slice();
    }
}
