const {
    SPINE_THRESHOLD,
    WRIST_THRESHOLD,
    calculateAngle,
    calculateSpineTilt,
    calculateWristAngle,
    classifyMetric,
    generateFeedback,
    getWritingHandAngle,
    hasValidPose,
    formatDateLocal,
    getLocalDateString
} = require('./frontend/poseUtils');

console.log('=== 开始运行测试 ===\n');

let passed = 0;
let failed = 0;

function test(name, fn) {
    try {
        fn();
        console.log(`✅ ${name}`);
        passed++;
    } catch (error) {
        console.log(`❌ ${name}`);
        console.log(`   错误: ${error.message}`);
        failed++;
    }
}

function expect(actual) {
    return {
        toBe(expected) {
            if (actual !== expected) {
                throw new Error(`期望 ${expected}, 实际 ${actual}`);
            }
        },
        toBeGreaterThan(expected) {
            if (actual <= expected) {
                throw new Error(`期望大于 ${expected}, 实际 ${actual}`);
            }
        },
        toBeLessThan(expected) {
            if (actual >= expected) {
                throw new Error(`期望小于 ${expected}, 实际 ${actual}`);
            }
        },
        toBeCloseTo(expected, precision = 2) {
            const multiplier = Math.pow(10, precision);
            const actualRounded = Math.round(actual * multiplier) / multiplier;
            const expectedRounded = Math.round(expected * multiplier) / multiplier;
            if (actualRounded !== expectedRounded) {
                throw new Error(`期望接近 ${expected}, 实际 ${actual}`);
            }
        },
        toMatch(regex) {
            if (!regex.test(actual)) {
                throw new Error(`期望匹配 ${regex}, 实际 "${actual}"`);
            }
        },
        toContain(expected) {
            if (!actual.includes(expected)) {
                throw new Error(`期望包含 "${expected}", 实际 "${actual}"`);
            }
        },
        toBeNull() {
            if (actual !== null) {
                throw new Error(`期望 null, 实际 ${actual}`);
            }
        },
        toBeTruthy() {
            if (!actual) {
                throw new Error(`期望为真, 实际 ${actual}`);
            }
        },
        toBeFalsy() {
            if (actual) {
                throw new Error(`期望为假, 实际 ${actual}`);
            }
        },
        toBeDefined() {
            if (actual === undefined) {
                throw new Error(`期望已定义, 实际 undefined`);
            }
        }
    };
}

console.log('--- 姿态检测容错 - 低亮度降级处理 ---\n');

test('关键点为空时返回无效', () => {
    const result = hasValidPose(null);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('no_landmarks');
});

test('肩膀关键点不可见时返回无效', () => {
    const landmarks = Array(33).fill(null);
    landmarks[11] = { x: 0.3, y: 0.3, visibility: 0.1 };
    landmarks[12] = { x: 0.7, y: 0.3, visibility: 0.1 };
    landmarks[23] = { x: 0.3, y: 0.7, visibility: 0.8 };
    landmarks[24] = { x: 0.7, y: 0.7, visibility: 0.8 };
    
    const result = hasValidPose(landmarks);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('missing_parts');
    expect(result.parts).toContain('肩膀');
});

test('髋部关键点不可见时返回无效', () => {
    const landmarks = Array(33).fill(null);
    landmarks[11] = { x: 0.3, y: 0.3, visibility: 0.8 };
    landmarks[12] = { x: 0.7, y: 0.3, visibility: 0.8 };
    landmarks[23] = { x: 0.3, y: 0.7, visibility: 0.1 };
    landmarks[24] = { x: 0.7, y: 0.7, visibility: 0.1 };
    
    const result = hasValidPose(landmarks);
    expect(result.valid).toBe(false);
    expect(result.parts).toContain('髋部');
});

test('所有关键点可见时返回有效', () => {
    const landmarks = Array(33).fill(null);
    landmarks[11] = { x: 0.3, y: 0.3, visibility: 0.8 };
    landmarks[12] = { x: 0.7, y: 0.3, visibility: 0.8 };
    landmarks[23] = { x: 0.3, y: 0.7, visibility: 0.8 };
    landmarks[24] = { x: 0.7, y: 0.7, visibility: 0.8 };
    
    const result = hasValidPose(landmarks);
    expect(result.valid).toBe(true);
    expect(result.reason).toBe('ok');
});

test('完全不可见时降级处理', () => {
    const landmarks = Array(33).fill(null);
    for (let i = 0; i < 33; i++) {
        landmarks[i] = { x: 0.5, y: 0.5, visibility: 0.01 };
    }
    
    const result = hasValidPose(landmarks);
    expect(result.valid).toBe(false);
});

console.log('\n--- 姿态检测 - 左右手镜像处理 ---\n');

test('正常直立时倾斜角度接近0', () => {
    const leftShoulder = { x: 0.3, y: 0.3 };
    const rightShoulder = { x: 0.7, y: 0.3 };
    const leftHip = { x: 0.3, y: 0.7 };
    const rightHip = { x: 0.7, y: 0.7 };
    
    const result = calculateSpineTilt(leftShoulder, rightShoulder, leftHip, rightHip, true);
    expect(result.angle).toBeCloseTo(0, 0);
});

test('镜像模式下用户向左倾斜应提示向左', () => {
    const leftShoulder = { x: 0.35, y: 0.3 };
    const rightShoulder = { x: 0.75, y: 0.3 };
    const leftHip = { x: 0.3, y: 0.7 };
    const rightHip = { x: 0.7, y: 0.7 };
    
    const result = calculateSpineTilt(leftShoulder, rightShoulder, leftHip, rightHip, true);
    expect(result.direction).toBe('左');
    expect(result.angle).toBeGreaterThan(0);
});

test('镜像模式下用户向右倾斜应提示向右', () => {
    const leftShoulder = { x: 0.25, y: 0.3 };
    const rightShoulder = { x: 0.65, y: 0.3 };
    const leftHip = { x: 0.3, y: 0.7 };
    const rightHip = { x: 0.7, y: 0.7 };
    
    const result = calculateSpineTilt(leftShoulder, rightShoulder, leftHip, rightHip, true);
    expect(result.direction).toBe('右');
    expect(result.angle).toBeGreaterThan(0);
});

test('非镜像模式下方向不翻转', () => {
    const leftShoulder = { x: 0.35, y: 0.3 };
    const rightShoulder = { x: 0.75, y: 0.3 };
    const leftHip = { x: 0.3, y: 0.7 };
    const rightHip = { x: 0.7, y: 0.7 };
    
    const resultMirrored = calculateSpineTilt(leftShoulder, rightShoulder, leftHip, rightHip, true);
    const resultNotMirrored = calculateSpineTilt(leftShoulder, rightShoulder, leftHip, rightHip, false);
    
    const directionsDiffer = resultMirrored.direction !== resultNotMirrored.direction;
    if (!directionsDiffer) {
        throw new Error(`期望镜像和非镜像模式方向不同，但实际都是 ${resultMirrored.direction}`);
    }
});

test('镜像模式下优先选择图像左侧手腕（用户右手）', () => {
    const result = getWritingHandAngle(45, 30, true);
    expect(result).toBe(45);
});

test('非镜像模式下优先选择图像右侧手腕（用户右手）', () => {
    const result = getWritingHandAngle(45, 30, false);
    expect(result).toBe(30);
});

console.log('\n--- 姿态评估 - classifyMetric ---\n');

test('值在警告阈值内为良好', () => {
    expect(classifyMetric(5, SPINE_THRESHOLD)).toBe('good');
    expect(classifyMetric(20, WRIST_THRESHOLD)).toBe('good');
});

test('值在警告和严重之间为警告', () => {
    expect(classifyMetric(15, SPINE_THRESHOLD)).toBe('warning');
    expect(classifyMetric(45, WRIST_THRESHOLD)).toBe('warning');
});

test('值超过严重阈值为差', () => {
    expect(classifyMetric(25, SPINE_THRESHOLD)).toBe('bad');
    expect(classifyMetric(70, WRIST_THRESHOLD)).toBe('bad');
});

console.log('\n--- 姿态反馈 - generateFeedback ---\n');

test('良好姿态给出正面反馈', () => {
    const spineData = { angle: 5, direction: '左' };
    const wristData = { angle: 20 };
    
    const feedback = generateFeedback(spineData, wristData);
    expect(feedback).toContain('脊柱姿态良好');
    expect(feedback).toContain('手腕角度适中');
});

test('警告姿态给出提醒', () => {
    const spineData = { angle: 15, direction: '右' };
    const wristData = { angle: 45 };
    
    const feedback = generateFeedback(spineData, wristData);
    expect(feedback).toContain('向右倾斜');
    expect(feedback).toContain('调整坐姿');
    expect(feedback).toContain('注意握笔姿势');
});

test('严重姿态给出强烈警告', () => {
    const spineData = { angle: 25, direction: '左' };
    const wristData = { angle: 70 };
    
    const feedback = generateFeedback(spineData, wristData);
    expect(feedback).toContain('严重向左倾斜');
    expect(feedback).toContain('立即挺直腰背');
    expect(feedback).toContain('放松手腕');
});

console.log('\n--- 时区处理 - UTC转换 ---\n');

test('正常日期转换', () => {
    const timestamp = '2026-05-11T10:30:00.000Z';
    const result = getLocalDateString(timestamp);
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test('跨天边界测试 - UTC 23:00', () => {
    const utcDateStr = '2026-05-11T23:00:00.000Z';
    const localDateStr = getLocalDateString(utcDateStr);
    expect(localDateStr).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test('新年跨天测试 - 12月31日23:00 UTC', () => {
    const utcDateStr = '2026-12-31T23:00:00.000Z';
    const localDateStr = getLocalDateString(utcDateStr);
    expect(localDateStr).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test('前端发送ISO格式时间戳', () => {
    const now = new Date();
    const isoString = now.toISOString();
    expect(isoString).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
});

test('ISO格式包含Z后缀（UTC时间）', () => {
    const isoString = '2026-05-11T10:30:00.000Z';
    expect(isoString.endsWith('Z')).toBe(true);
});

test('ISO格式可以被Date正确解析', () => {
    const isoString = '2026-05-11T10:30:00.000Z';
    const parsedDate = new Date(isoString);
    
    expect(parsedDate.getUTCFullYear()).toBe(2026);
    expect(parsedDate.getUTCMonth()).toBe(4);
    expect(parsedDate.getUTCDate()).toBe(11);
    expect(parsedDate.getUTCHours()).toBe(10);
    expect(parsedDate.getUTCMinutes()).toBe(30);
});

test('月末边界测试 - 1月31日23:00 UTC', () => {
    const testCases = [
        '2026-01-31T23:00:00.000Z',
        '2026-02-28T23:00:00.000Z',
        '2026-04-30T23:00:00.000Z',
        '2026-12-31T23:00:00.000Z'
    ];
    
    testCases.forEach(utcDateStr => {
        const localDateStr = getLocalDateString(utcDateStr);
        expect(localDateStr).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
});

test('闰年2月29日', () => {
    const utcDateStr = '2028-02-29T12:00:00.000Z';
    const localDateStr = getLocalDateString(utcDateStr);
    expect(localDateStr).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

console.log('\n=== 测试完成 ===');
console.log(`通过: ${passed}, 失败: ${failed}`);
console.log(`通过率: ${passed + failed > 0 ? Math.round(passed / (passed + failed) * 100) : 0}%\n`);

process.exit(failed > 0 ? 1 : 0);
