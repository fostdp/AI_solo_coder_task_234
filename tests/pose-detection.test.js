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
} = require('../frontend/poseUtils');

describe('姿态检测容错 - 低亮度降级处理', () => {
    
    describe('hasValidPose - 关键点有效性检测', () => {
        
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

        test('肩膀和髋部都不可见时返回两个缺失部位', () => {
            const landmarks = Array(33).fill(null);
            landmarks[11] = { x: 0.3, y: 0.3, visibility: 0.1 };
            landmarks[12] = { x: 0.7, y: 0.3, visibility: 0.1 };
            landmarks[23] = { x: 0.3, y: 0.7, visibility: 0.1 };
            landmarks[24] = { x: 0.7, y: 0.7, visibility: 0.1 };
            
            const result = hasValidPose(landmarks);
            expect(result.valid).toBe(false);
            expect(result.parts).toContain('肩膀');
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

        test('可见度阈值边界测试 - 刚好等于阈值时有效', () => {
            const landmarks = Array(33).fill(null);
            landmarks[11] = { x: 0.3, y: 0.3, visibility: 0.5 };
            landmarks[12] = { x: 0.7, y: 0.3, visibility: 0.5 };
            landmarks[23] = { x: 0.3, y: 0.7, visibility: 0.5 };
            landmarks[24] = { x: 0.7, y: 0.7, visibility: 0.5 };
            
            const result = hasValidPose(landmarks, 0.5);
            expect(result.valid).toBe(false);
        });

        test('可见度阈值边界测试 - 略高于阈值时有效', () => {
            const landmarks = Array(33).fill(null);
            landmarks[11] = { x: 0.3, y: 0.3, visibility: 0.51 };
            landmarks[12] = { x: 0.7, y: 0.3, visibility: 0.51 };
            landmarks[23] = { x: 0.3, y: 0.7, visibility: 0.51 };
            landmarks[24] = { x: 0.7, y: 0.7, visibility: 0.51 };
            
            const result = hasValidPose(landmarks, 0.5);
            expect(result.valid).toBe(true);
        });
    });

    describe('低亮度场景模拟测试', () => {
        
        test('完全不可见时降级处理', () => {
            const landmarks = Array(33).fill(null);
            for (let i = 0; i < 33; i++) {
                landmarks[i] = { x: 0.5, y: 0.5, visibility: 0.01 };
            }
            
            const result = hasValidPose(landmarks);
            expect(result.valid).toBe(false);
        });

        test('部分可见但关键部位缺失时降级', () => {
            const landmarks = Array(33).fill(null);
            landmarks[0] = { x: 0.5, y: 0.1, visibility: 0.9 };
            landmarks[11] = { x: 0.3, y: 0.3, visibility: 0.3 };
            landmarks[12] = { x: 0.7, y: 0.3, visibility: 0.3 };
            landmarks[23] = { x: 0.3, y: 0.7, visibility: 0.3 };
            landmarks[24] = { x: 0.7, y: 0.7, visibility: 0.3 };
            
            const result = hasValidPose(landmarks);
            expect(result.valid).toBe(false);
        });
    });
});

describe('姿态检测 - 左右手镜像处理', () => {
    
    describe('calculateSpineTilt - 脊柱倾斜方向计算', () => {
        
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
            
            expect(resultMirrored.direction).not.toBe(resultNotMirrored.direction);
            expect(resultMirrored.angle).toBe(resultNotMirrored.angle);
        });

        test('严重倾斜角度计算正确', () => {
            const leftShoulder = { x: 0.5, y: 0.3 };
            const rightShoulder = { x: 0.9, y: 0.3 };
            const leftHip = { x: 0.1, y: 0.7 };
            const rightHip = { x: 0.5, y: 0.7 };
            
            const result = calculateSpineTilt(leftShoulder, rightShoulder, leftHip, rightHip, true);
            expect(result.angle).toBeGreaterThan(45);
        });
    });

    describe('getWritingHandAngle - 握笔手选择', () => {
        
        test('镜像模式下优先选择图像左侧手腕（用户右手）', () => {
            const leftWristAngle = 45;
            const rightWristAngle = 30;
            
            const result = getWritingHandAngle(leftWristAngle, rightWristAngle, true);
            expect(result).toBe(45);
        });

        test('非镜像模式下优先选择图像右侧手腕（用户右手）', () => {
            const leftWristAngle = 45;
            const rightWristAngle = 30;
            
            const result = getWritingHandAngle(leftWristAngle, rightWristAngle, false);
            expect(result).toBe(30);
        });

        test('镜像模式下图像左侧手腕不可见时使用右侧', () => {
            const leftWristAngle = null;
            const rightWristAngle = 30;
            
            const result = getWritingHandAngle(leftWristAngle, rightWristAngle, true);
            expect(result).toBe(30);
        });

        test('非镜像模式下图像右侧手腕不可见时使用左侧', () => {
            const leftWristAngle = 45;
            const rightWristAngle = null;
            
            const result = getWritingHandAngle(leftWristAngle, rightWristAngle, false);
            expect(result).toBe(45);
        });

        test('默认为镜像模式', () => {
            const leftWristAngle = 45;
            const rightWristAngle = 30;
            
            const resultDefault = getWritingHandAngle(leftWristAngle, rightWristAngle);
            const resultMirrored = getWritingHandAngle(leftWristAngle, rightWristAngle, true);
            
            expect(resultDefault).toBe(resultMirrored);
        });
    });
});

describe('姿态评估 - classifyMetric', () => {
    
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

    test('边界值测试', () => {
        expect(classifyMetric(10, SPINE_THRESHOLD)).toBe('good');
        expect(classifyMetric(20, SPINE_THRESHOLD)).toBe('warning');
        expect(classifyMetric(30, WRIST_THRESHOLD)).toBe('good');
        expect(classifyMetric(60, WRIST_THRESHOLD)).toBe('warning');
    });
});

describe('姿态反馈 - generateFeedback', () => {
    
    test('良好姿态给出正面反馈', () => {
        const spineData = { angle: 5, direction: '左' };
        const wristData = { angle: 20 };
        
        const feedback = generateFeedback(spineData, wristData);
        expect(feedback).toContain('✅ 脊柱姿态良好');
        expect(feedback).toContain('✅ 手腕角度适中');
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

    test('方向描述正确', () => {
        const spineDataLeft = { angle: 15, direction: '左' };
        const spineDataRight = { angle: 15, direction: '右' };
        const wristData = { angle: 20 };
        
        expect(generateFeedback(spineDataLeft, wristData)).toContain('向左倾斜');
        expect(generateFeedback(spineDataRight, wristData)).toContain('向右倾斜');
    });
});
