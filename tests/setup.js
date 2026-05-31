const { JSDOM } = require('jsdom');

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
    pretendToBeVisual: true
});

global.window = dom.window;
global.document = dom.window.document;
global.navigator = dom.window.navigator;
global.HTMLCanvasElement = dom.window.HTMLCanvasElement;

global.requestAnimationFrame = (callback) => setTimeout(callback, 0);
global.cancelAnimationFrame = (id) => clearTimeout(id);

beforeEach(() => {
    document.body.innerHTML = `
        <div id="app-container">
            <video id="video" autoplay playsinline muted></video>
            <canvas id="canvas"></canvas>
            <div id="loading" class="loading"></div>
            <span id="spine-value" class="value">--°</span>
            <span id="wrist-value" class="value">--°</span>
            <span id="spine-status" class="status"></span>
            <span id="wrist-status" class="status"></span>
            <p id="feedback-text">请调整姿势，让摄像头捕捉到上半身</p>
            <button id="capture-btn" disabled>📸 拍照保存</button>
            <div id="history-list"></div>
            <button id="refresh-btn">🔄 刷新</button>
        </div>
    `;
});
