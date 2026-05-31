const SPINE_THRESHOLD = { warning: 10, bad: 20 };
const WRIST_THRESHOLD = { warning: 30, bad: 60 };

function calculateAngle(a, b, c) {
    const angle = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
    return Math.abs(angle * 180 / Math.PI);
}

function calculateSpineTilt(leftShoulder, rightShoulder, leftHip, rightHip, isMirrored = true) {
    const shoulderMid = {
        x: (leftShoulder.x + rightShoulder.x) / 2,
        y: (leftShoulder.y + rightShoulder.y) / 2
    };
    const hipMid = {
        x: (leftHip.x + rightHip.x) / 2,
        y: (leftHip.y + rightHip.y) / 2
    };
    
    const dx = shoulderMid.x - hipMid.x;
    const dy = shoulderMid.y - hipMid.y;
    
    const angle = Math.atan2(Math.abs(dx), Math.abs(dy)) * 180 / Math.PI;
    const rawDirection = dx > 0 ? '右' : '左';
    const direction = isMirrored ? (rawDirection === '右' ? '左' : '右') : rawDirection;
    
    return { angle, direction };
}

function calculateWristAngle(shoulder, elbow, wrist) {
    return calculateAngle(shoulder, elbow, wrist);
}

function classifyMetric(value, thresholds) {
    if (value <= thresholds.warning) return 'good';
    if (value <= thresholds.bad) return 'warning';
    return 'bad';
}

function generateFeedback(spineData, wristData) {
    const feedback = [];
    
    if (spineData.angle > SPINE_THRESHOLD.bad) {
        feedback.push(`⚠️ 脊柱严重向${spineData.direction}倾斜${Math.round(spineData.angle)}°，请立即挺直腰背！`);
    } else if (spineData.angle > SPINE_THRESHOLD.warning) {
        feedback.push(`⚠️ 脊柱向${spineData.direction}倾斜${Math.round(spineData.angle)}°，请调整坐姿。`);
    } else {
        feedback.push('✅ 脊柱姿态良好。');
    }
    
    if (wristData.angle > WRIST_THRESHOLD.bad) {
        feedback.push(`⚠️ 手腕角度过大(${Math.round(wristData.angle)}°)，请放松手腕，保持自然弯曲。`);
    } else if (wristData.angle > WRIST_THRESHOLD.warning) {
        feedback.push(`⚠️ 手腕角度偏大(${Math.round(wristData.angle)}°)，注意握笔姿势。`);
    } else {
        feedback.push('✅ 手腕角度适中。');
    }
    
    return feedback.join(' ');
}

function getWritingHandAngle(leftWristAngle, rightWristAngle, isMirrored = true) {
    if (isMirrored) {
        return leftWristAngle !== null ? leftWristAngle : rightWristAngle;
    }
    return rightWristAngle !== null ? rightWristAngle : leftWristAngle;
}

function hasValidPose(landmarks, visibilityThreshold = 0.5) {
    if (!landmarks) return { valid: false, reason: 'no_landmarks' };
    
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
    
    const missingParts = [];
    
    const hasLeftShoulder = leftShoulder && leftShoulder.visibility > visibilityThreshold;
    const hasRightShoulder = rightShoulder && rightShoulder.visibility > visibilityThreshold;
    const hasLeftHip = leftHip && leftHip.visibility > visibilityThreshold;
    const hasRightHip = rightHip && rightHip.visibility > visibilityThreshold;
    
    if (!hasLeftShoulder || !hasRightShoulder) missingParts.push('肩膀');
    if (!hasLeftHip || !hasRightHip) missingParts.push('髋部');
    
    if (missingParts.length > 0) {
        return { valid: false, reason: 'missing_parts', parts: missingParts };
    }
    
    return { valid: true, reason: 'ok' };
}

function formatDateLocal(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function getLocalDateString(timestamp) {
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

module.exports = {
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
};
