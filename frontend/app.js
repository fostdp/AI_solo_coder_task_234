const videoElement = document.getElementById('video');
const canvasElement = document.getElementById('canvas');
const canvasCtx = canvasElement.getContext('2d');
const loadingElement = document.getElementById('loading');

const spineValueEl = document.getElementById('spine-value');
const wristValueEl = document.getElementById('wrist-value');
const spineStatusEl = document.getElementById('spine-status');
const wristStatusEl = document.getElementById('wrist-status');
const feedbackTextEl = document.getElementById('feedback-text');
const captureBtn = document.getElementById('capture-btn');

let currentPoseData = null;
let pose = null;
let camera = null;

const SPINE_THRESHOLD = { warning: 10, bad: 20 };
const WRIST_THRESHOLD = { warning: 30, bad: 60 };

let currentSessionId = null;
let sessionStartTime = null;
let sessionTimerInterval = null;
let restReminderTimeout = null;
let isSessionActive = false;

let postureHistory = [];
let pressureHistory = [];

let userProfile = {
    userId: 'default',
    name: '用户',
    isParent: false,
    dailyGoalMinutes: 30,
    restIntervalMinutes: 45,
    childName: '',
    childDailyGoal: 30
};

function showToast(message, duration = 3000) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = 'slideDown 0.3s ease reverse';
        setTimeout(() => container.removeChild(toast), 300);
    }, duration);
}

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

function updateUI(spineData, wristData, results) {
    const spineClass = classifyMetric(spineData.angle, SPINE_THRESHOLD);
    const wristClass = classifyMetric(wristData.angle, WRIST_THRESHOLD);
    
    spineValueEl.textContent = `${Math.round(spineData.angle)}°`;
    spineStatusEl.textContent = spineClass === 'good' ? '良好' : spineClass === 'warning' ? '注意' : '需矫正';
    spineStatusEl.className = `status ${spineClass}`;
    
    wristValueEl.textContent = `${Math.round(wristData.angle)}°`;
    wristStatusEl.textContent = wristClass === 'good' ? '良好' : wristClass === 'warning' ? '注意' : '需矫正';
    wristStatusEl.className = `status ${wristClass}`;
    
    feedbackTextEl.textContent = generateFeedback(spineData, wristData);
    
    const postureStatus = (spineClass === 'good' && wristClass === 'good') ? 'good' :
                          (spineClass === 'bad' || wristClass === 'bad') ? 'bad' : 'warning';
    
    currentPoseData = {
        spineTilt: spineData.angle,
        wristAngle: wristData.angle,
        postureStatus,
        feedback: generateFeedback(spineData, wristData),
        results
    };
    
    if (isSessionActive) {
        postureHistory.push({
            timestamp: Date.now(),
            spineTilt: spineData.angle,
            wristAngle: wristData.angle,
            postureStatus
        });
    }
    
    captureBtn.disabled = false;
    document.getElementById('save-portfolio-btn').style.display = 'inline-block';
}

function drawPoseResults(results) {
    try {
        if (!results || !results.image) {
            return;
        }
        
        canvasElement.width = videoElement.videoWidth;
        canvasElement.height = videoElement.videoHeight;
        
        canvasCtx.save();
        canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
        canvasCtx.drawImage(results.image, 0, 0, canvasElement.width, canvasElement.height);
        
        if (!results.poseLandmarks) {
            feedbackTextEl.textContent = '⚠️ 无法检测到身体，请调整光线或位置，确保上半身完全进入画面';
            captureBtn.disabled = true;
            canvasCtx.restore();
            return;
        }
        
        drawConnectors(canvasCtx, results.poseLandmarks, POSE_CONNECTIONS,
                       {color: '#00FF00', lineWidth: 4});
        drawLandmarks(canvasCtx, results.poseLandmarks,
                      {color: '#FF0000', lineWidth: 2});
        
        const landmarks = results.poseLandmarks;
        
        const leftShoulder = landmarks[11];
        const rightShoulder = landmarks[12];
        const leftHip = landmarks[23];
        const rightHip = landmarks[24];
        const leftElbow = landmarks[13];
        const rightElbow = landmarks[14];
        const leftWrist = landmarks[15];
        const rightWrist = landmarks[16];
        
        const visibilityThreshold = 0.5;
        const hasShoulders = leftShoulder && rightShoulder && 
                            leftShoulder.visibility > visibilityThreshold && 
                            rightShoulder.visibility > visibilityThreshold;
        const hasHips = leftHip && rightHip && 
                        leftHip.visibility > visibilityThreshold && 
                        rightHip.visibility > visibilityThreshold;
        
        if (!hasShoulders || !hasHips) {
            const missingParts = [];
            if (!hasShoulders) missingParts.push('肩膀');
            if (!hasHips) missingParts.push('髋部');
            feedbackTextEl.textContent = `⚠️ 无法完整检测到${missingParts.join('和')}，请调整位置确保上半身完全可见`;
            captureBtn.disabled = true;
            canvasCtx.restore();
            return;
        }
        
        const isMirrored = true;
        
        const spineData = calculateSpineTilt(leftShoulder, rightShoulder, leftHip, rightHip, isMirrored);
        
        const leftWristAngle = leftWrist && leftElbow && 
                              leftWrist.visibility > visibilityThreshold && 
                              leftElbow.visibility > visibilityThreshold
            ? calculateWristAngle(leftShoulder, leftElbow, leftWrist) 
            : null;
        const rightWristAngle = rightWrist && rightElbow && 
                               rightWrist.visibility > visibilityThreshold && 
                               rightElbow.visibility > visibilityThreshold
            ? calculateWristAngle(rightShoulder, rightElbow, rightWrist)
            : null;
        
        const writingHandAngle = isMirrored 
            ? (leftWristAngle !== null ? leftWristAngle : rightWristAngle)
            : (rightWristAngle !== null ? rightWristAngle : leftWristAngle);
        
        const wristAngle = writingHandAngle !== null ? writingHandAngle : 0;
        
        const wristData = { angle: wristAngle };
        
        updateUI(spineData, wristData, results);
        
        const shoulderMidX = (leftShoulder.x + rightShoulder.x) / 2 * canvasElement.width;
        const shoulderMidY = (leftShoulder.y + rightShoulder.y) / 2 * canvasElement.height;
        const hipMidX = (leftHip.x + rightHip.x) / 2 * canvasElement.width;
        const hipMidY = (leftHip.y + rightHip.y) / 2 * canvasElement.height;
        
        const spineClass = classifyMetric(spineData.angle, SPINE_THRESHOLD);
        canvasCtx.strokeStyle = spineClass === 'good' ? '#28a745' : 
                                spineClass === 'warning' ? '#ffc107' : '#dc3545';
        canvasCtx.lineWidth = 5;
        canvasCtx.beginPath();
        canvasCtx.moveTo(shoulderMidX, shoulderMidY);
        canvasCtx.lineTo(hipMidX, hipMidY);
        canvasCtx.stroke();
        
        if (leftWristAngle !== null) {
            const wristClass = classifyMetric(leftWristAngle, WRIST_THRESHOLD);
            canvasCtx.strokeStyle = wristClass === 'good' ? '#28a745' : 
                                    wristClass === 'warning' ? '#ffc107' : '#dc3545';
            canvasCtx.lineWidth = 3;
            canvasCtx.beginPath();
            canvasCtx.moveTo(leftElbow.x * canvasElement.width, leftElbow.y * canvasElement.height);
            canvasCtx.lineTo(leftWrist.x * canvasElement.width, leftWrist.y * canvasElement.height);
            canvasCtx.stroke();
        }
        
        if (rightWristAngle !== null) {
            const wristClass = classifyMetric(rightWristAngle, WRIST_THRESHOLD);
            canvasCtx.strokeStyle = wristClass === 'good' ? '#28a745' : 
                                    wristClass === 'warning' ? '#ffc107' : '#dc3545';
            canvasCtx.lineWidth = 3;
            canvasCtx.beginPath();
            canvasCtx.moveTo(rightElbow.x * canvasElement.width, rightElbow.y * canvasElement.height);
            canvasCtx.lineTo(rightWrist.x * canvasElement.width, rightWrist.y * canvasElement.height);
            canvasCtx.stroke();
        }
        
        canvasCtx.restore();
    } catch (error) {
        console.error('姿态检测出错:', error);
        feedbackTextEl.textContent = '⚠️ 检测出错：' + error.message + '，请刷新页面重试';
        captureBtn.disabled = true;
        try { canvasCtx.restore(); } catch(e) {}
    }
}

function onResults(results) {
    try {
        loadingElement.classList.add('hidden');
        drawPoseResults(results);
    } catch (error) {
        console.error('onResults 出错:', error);
        feedbackTextEl.textContent = '⚠️ 检测出错，请刷新页面重试';
    }
}

async function initPose() {
    pose = new Pose({
        locateFile: (file) => {
            return `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`;
        }
    });
    
    pose.setOptions({
        modelComplexity: 1,
        smoothLandmarks: true,
        enableSegmentation: false,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
    });
    
    pose.onResults(onResults);
    
    camera = new Camera(videoElement, {
        onFrame: async () => {
            await pose.send({image: videoElement});
        },
        width: 480,
        height: 640
    });
    
    await camera.start();
}

function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function updateTimerDisplay() {
    const elapsed = Math.floor((Date.now() - sessionStartTime) / 1000);
    document.getElementById('practice-timer').textContent = formatTime(elapsed);
    
    const goalMinutes = userProfile.isParent ? userProfile.childDailyGoal : userProfile.dailyGoalMinutes;
    const currentMinutes = elapsed / 60;
    const progress = Math.min((currentMinutes / goalMinutes) * 100, 100);
    document.getElementById('goal-progress-fill').style.width = `${progress}%`;
    
    const goalLabel = userProfile.isParent ? `${userProfile.childName}的今日目标` : '今日目标';
    document.getElementById('goal-text').textContent = `${goalLabel}: ${goalMinutes}分钟`;
}

async function startSession() {
    if (isSessionActive) return;
    
    try {
        const response = await fetch('/api/sessions/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                userId: userProfile.userId,
                timestamp: new Date().toISOString()
            })
        });
        const result = await response.json();
        
        if (result.success) {
            currentSessionId = result.sessionId;
            sessionStartTime = Date.now();
            postureHistory = [];
            pressureHistory = [];
            isSessionActive = true;
            
            document.getElementById('start-session-btn').style.display = 'none';
            document.getElementById('end-session-btn').style.display = 'inline-block';
            
            sessionTimerInterval = setInterval(updateTimerDisplay, 1000);
            
            const restInterval = userProfile.restIntervalMinutes * 60 * 1000;
            restReminderTimeout = setTimeout(showRestReminder, restInterval);
            
            showToast('练习开始！保持良好姿势，加油！');
        }
    } catch (error) {
        showToast('启动会话失败: ' + error.message);
    }
}

function showRestReminder() {
    const reminder = document.getElementById('rest-reminder');
    const restMinutes = userProfile.restIntervalMinutes;
    reminder.querySelector('p').textContent = `您已经练习了${restMinutes}分钟，建议休息一下！`;
    reminder.style.display = 'flex';
}

function hideRestReminder() {
    document.getElementById('rest-reminder').style.display = 'none';
}

async function takeRest() {
    hideRestReminder();
    
    if (restReminderTimeout) {
        clearTimeout(restReminderTimeout);
    }
    
    showToast('开始休息10分钟，记得活动一下身体！');
    
    setTimeout(() => {
        showToast('休息结束，可以继续练习了！');
        const restInterval = userProfile.restIntervalMinutes * 60 * 1000;
        restReminderTimeout = setTimeout(showRestReminder, restInterval);
    }, 10 * 60 * 1000);
}

function continueWithoutRest() {
    hideRestReminder();
    
    if (restReminderTimeout) {
        clearTimeout(restReminderTimeout);
    }
    
    const restInterval = userProfile.restIntervalMinutes * 60 * 1000;
    restReminderTimeout = setTimeout(showRestReminder, restInterval);
    
    showToast('继续练习，但建议适时休息！');
}

async function endSession() {
    if (!isSessionActive || !currentSessionId) return;
    
    clearInterval(sessionTimerInterval);
    if (restReminderTimeout) {
        clearTimeout(restReminderTimeout);
    }
    
    const durationSeconds = Math.floor((Date.now() - sessionStartTime) / 1000);
    
    const goodPostureCount = postureHistory.filter(p => p.postureStatus === 'good').length;
    const goodPosturePercentage = postureHistory.length > 0 
        ? (goodPostureCount / postureHistory.length) * 100 
        : 0;
    
    const avgSpineTilt = postureHistory.length > 0
        ? postureHistory.reduce((sum, p) => sum + p.spineTilt, 0) / postureHistory.length
        : 0;
    const avgWristAngle = postureHistory.length > 0
        ? postureHistory.reduce((sum, p) => sum + p.wristAngle, 0) / postureHistory.length
        : 0;
    
    try {
        await fetch(`/api/sessions/${currentSessionId}/end`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                durationSeconds,
                goodPosturePercentage,
                avgSpineTilt,
                avgWristAngle,
                restTaken: 0,
                timestamp: new Date().toISOString()
            })
        });
        
        if (pressureHistory.length > 0) {
            for (const reading of pressureHistory) {
                await fetch('/api/pressure', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        sessionId: currentSessionId,
                        ...reading
                    })
                });
            }
        }
        
        isSessionActive = false;
        currentSessionId = null;
        
        document.getElementById('start-session-btn').style.display = 'inline-block';
        document.getElementById('end-session-btn').style.display = 'none';
        document.getElementById('practice-timer').textContent = '00:00';
        
        showToast(`练习结束！良好姿势占比: ${Math.round(goodPosturePercentage)}%`);
        
        updateBadges();
        loadTodayStats();
    } catch (error) {
        showToast('结束会话失败: ' + error.message);
    }
}

function initPressureDetection() {
    const pressurePanel = document.getElementById('pressure-panel');
    
    document.addEventListener('pointerdown', (e) => {
        if (e.pressure && e.pressure > 0) {
            pressurePanel.style.display = 'block';
        }
    });
    
    document.addEventListener('pointermove', (e) => {
        if (e.pressure > 0 && isSessionActive) {
            updatePressureDisplay(e.pressure, e.tiltX || 0, e.tiltY || 0);
            
            pressureHistory.push({
                pressure: e.pressure,
                tiltX: e.tiltX || 0,
                tiltY: e.tiltY || 0,
                timestamp: new Date().toISOString()
            });
        }
    });
}

function updatePressureDisplay(pressure, tiltX, tiltY) {
    const pressurePercent = pressure * 100;
    document.getElementById('pressure-fill').style.width = `${pressurePercent}%`;
    document.getElementById('pressure-value').textContent = `${Math.round(pressurePercent)}%`;
    
    let feedback = '';
    if (pressure < 0.3) {
        feedback = '握笔过轻，注意力度控制';
    } else if (pressure < 0.7) {
        feedback = '握笔力度适中，保持！';
    } else {
        feedback = '握笔过重，放松一下手腕';
    }
    
    document.getElementById('pressure-feedback').textContent = feedback;
}

async function captureAndSave() {
    if (!currentPoseData) {
        alert('请先等待姿态检测就绪');
        return;
    }
    
    captureBtn.disabled = true;
    captureBtn.textContent = '保存中...';
    
    try {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvasElement.width;
        tempCanvas.height = canvasElement.height;
        const tempCtx = tempCanvas.getContext('2d');
        tempCtx.drawImage(canvasElement, 0, 0);
        const photoData = tempCanvas.toDataURL('image/png');
        
        const localTimestamp = new Date().toISOString();
        
        const response = await fetch('/api/records', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                spineTilt: currentPoseData.spineTilt,
                wristAngle: currentPoseData.wristAngle,
                postureStatus: currentPoseData.postureStatus,
                feedback: currentPoseData.feedback,
                photo: photoData,
                timestamp: localTimestamp
            })
        });
        
        const result = await response.json();
        
        if (result.success) {
            showToast('记录保存成功！');
        } else {
            showToast('保存失败：' + result.error);
        }
    } catch (error) {
        showToast('保存失败：' + error.message);
    } finally {
        captureBtn.disabled = false;
        captureBtn.textContent = '📸 拍照保存';
    }
}

function openPortfolioModal() {
    if (!currentPoseData) {
        showToast('请先等待姿态检测就绪');
        return;
    }
    document.getElementById('portfolio-modal').style.display = 'flex';
}

function closePortfolioModal() {
    document.getElementById('portfolio-modal').style.display = 'none';
    document.getElementById('portfolio-title').value = '';
    document.getElementById('portfolio-description').value = '';
    document.getElementById('portfolio-tags').value = '';
}

async function saveToPortfolio() {
    const title = document.getElementById('portfolio-title').value.trim();
    if (!title) {
        showToast('请输入作品名称');
        return;
    }
    
    const description = document.getElementById('portfolio-description').value.trim();
    const tags = document.getElementById('portfolio-tags').value.trim();
    
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = canvasElement.width;
    tempCanvas.height = canvasElement.height;
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.drawImage(canvasElement, 0, 0);
    const photoData = tempCanvas.toDataURL('image/png');
    
    const postureScore = calculatePostureScore(currentPoseData);
    
    try {
        const response = await fetch('/api/portfolio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                userId: userProfile.userId,
                title,
                description,
                photo: photoData,
                postureScore,
                tags,
                timestamp: new Date().toISOString()
            })
        });
        
        const result = await response.json();
        
        if (result.success) {
            showToast('作品保存成功！');
            closePortfolioModal();
            loadPortfolio();
        } else {
            showToast('保存失败：' + result.error);
        }
    } catch (error) {
        showToast('保存失败：' + error.message);
    }
}

function calculatePostureScore(poseData) {
    let score = 100;
    
    if (poseData.spineTilt > SPINE_THRESHOLD.bad) {
        score -= 30;
    } else if (poseData.spineTilt > SPINE_THRESHOLD.warning) {
        score -= 15;
    }
    
    if (poseData.wristAngle > WRIST_THRESHOLD.bad) {
        score -= 30;
    } else if (poseData.wristAngle > WRIST_THRESHOLD.warning) {
        score -= 15;
    }
    
    return Math.max(0, Math.min(100, score));
}

async function loadHistory() {
    const historyList = document.getElementById('history-list');
    
    try {
        const response = await fetch('/api/records');
        const result = await response.json();
        
        if (!result.success) {
            historyList.innerHTML = '<p class="empty-message">加载失败</p>';
            return;
        }
        
        const records = result.records;
        
        if (records.length === 0) {
            historyList.innerHTML = '<p class="empty-message">暂无记录</p>';
            return;
        }
        
        historyList.innerHTML = records.map(record => `
            <div class="history-card" data-id="${record.id}">
                <div class="date">${formatDate(record.timestamp)}</div>
                <span class="posture-status ${record.posture_status}">
                    ${record.posture_status === 'good' ? '✅ 姿势良好' : 
                      record.posture_status === 'warning' ? '⚠️ 需注意' : '❌ 需矫正'}
                </span>
                <div class="metrics">
                    <div class="metric-item">
                        <span class="metric-label">脊柱倾斜</span>
                        <span class="metric-value">${Math.round(record.spine_tilt)}°</span>
                    </div>
                    <div class="metric-item">
                        <span class="metric-label">手腕角度</span>
                        <span class="metric-value">${Math.round(record.wrist_angle)}°</span>
                    </div>
                </div>
                <div class="feedback">${record.feedback}</div>
                ${record.photo_path ? `<img src="${record.photo_path}" alt="练习照片">` : ''}
                <button class="delete-btn" onclick="deleteRecord(${record.id})">删除记录</button>
            </div>
        `).join('');
    } catch (error) {
        historyList.innerHTML = '<p class="empty-message">加载失败：' + error.message + '</p>';
    }
}

async function deleteRecord(id) {
    if (!confirm('确定要删除这条记录吗？')) return;
    
    try {
        await fetch(`/api/records/${id}`, { method: 'DELETE' });
        loadHistory();
    } catch (error) {
        showToast('删除失败：' + error.message);
    }
}

async function loadPortfolio() {
    const portfolioGrid = document.getElementById('portfolio-grid');
    
    try {
        const response = await fetch(`/api/portfolio?userId=${userProfile.userId}`);
        const result = await response.json();
        
        if (!result.success || result.items.length === 0) {
            portfolioGrid.innerHTML = '<p class="empty-message">还没有作品，开始练习并保存您的第一幅书法吧！</p>';
            return;
        }
        
        portfolioGrid.innerHTML = result.items.map(item => `
            <div class="portfolio-item" onclick="deletePortfolio(${item.id})">
                ${item.photo_path ? `<img src="${item.photo_path}" alt="${item.title}">` : ''}
                <div class="portfolio-item-info">
                    <div class="portfolio-item-title">${item.title}</div>
                    <div class="portfolio-item-date">${formatDate(item.created_at)}</div>
                    <div class="portfolio-item-score">
                        <span class="score-badge">⭐ ${item.posture_score}分</span>
                    </div>
                </div>
            </div>
        `).join('');
    } catch (error) {
        portfolioGrid.innerHTML = '<p class="empty-message">加载失败：' + error.message + '</p>';
    }
}

async function deletePortfolio(id) {
    if (!confirm('确定要删除这个作品吗？')) return;
    
    try {
        await fetch(`/api/portfolio/${id}`, { method: 'DELETE' });
        loadPortfolio();
    } catch (error) {
        showToast('删除失败：' + error.message);
    }
}

async function loadTodayStats() {
    try {
        const response = await fetch(`/api/sessions/today?userId=${userProfile.userId}`);
        const result = await response.json();
        
        if (result.success) {
            document.getElementById('today-minutes').textContent = result.totalMinutes;
            document.getElementById('sessions-count').textContent = result.sessions.length;
            
            const goodPostureSessions = result.sessions.filter(s => 
                s.good_posture_percentage >= 70
            ).length;
            const goodPercent = result.sessions.length > 0
                ? Math.round((goodPostureSessions / result.sessions.length) * 100)
                : 0;
            document.getElementById('good-posture-percent').textContent = `${goodPercent}%`;
        }
    } catch (error) {
        console.error('加载今日统计失败:', error);
    }
    
    loadWeeklyStats();
    loadHistory();
}

async function loadWeeklyStats() {
    try {
        const response = await fetch(`/api/sessions/stats?userId=${userProfile.userId}&days=7`);
        const result = await response.json();
        
        if (result.success) {
            const barsContainer = document.getElementById('weekly-bars');
            const days = ['日', '一', '二', '三', '四', '五', '六'];
            
            const today = new Date();
            const weeklyData = [];
            
            for (let i = 6; i >= 0; i--) {
                const date = new Date(today);
                date.setDate(date.getDate() - i);
                const dateStr = date.toISOString().split('T')[0];
                const dayStat = result.stats.find(s => s.date === dateStr);
                weeklyData.push({
                    day: days[date.getDay()],
                    minutes: dayStat ? dayStat.totalMinutes : 0,
                    date: dateStr
                });
            }
            
            const maxMinutes = Math.max(...weeklyData.map(d => d.minutes), 30);
            
            barsContainer.innerHTML = weeklyData.map(d => `
                <div class="bar-item">
                    <div class="bar" style="height: ${(d.minutes / maxMinutes) * 100}%"></div>
                    <span class="bar-label">${d.day}</span>
                </div>
            `).join('');
        }
    } catch (error) {
        console.error('加载周统计失败:', error);
    }
}

function formatDate(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    });
}

async function loadUserProfile() {
    try {
        const response = await fetch(`/api/profile?userId=${userProfile.userId}`);
        const result = await response.json();
        
        if (result.success) {
            userProfile = {
                ...userProfile,
                ...result.profile,
                isParent: result.profile.is_parent === 1
            };
            
            document.getElementById('profile-name').textContent = 
                userProfile.isParent && userProfile.name 
                    ? userProfile.name 
                    : (userProfile.name || '用户');
            document.getElementById('profile-role').textContent = 
                userProfile.isParent ? '亲子模式' : '普通用户';
            
            document.getElementById('daily-goal').value = userProfile.dailyGoalMinutes;
            document.getElementById('rest-interval').value = userProfile.restIntervalMinutes;
            document.getElementById('parent-mode-toggle').checked = userProfile.isParent;
            
            if (userProfile.isParent) {
                document.getElementById('parent-options').style.display = 'block';
                document.getElementById('child-name').value = userProfile.childName || '';
                document.getElementById('child-daily-goal').value = userProfile.childDailyGoal || 30;
            }
        }
    } catch (error) {
        console.error('加载用户配置失败:', error);
    }
}

async function saveUserProfile() {
    userProfile.dailyGoalMinutes = parseInt(document.getElementById('daily-goal').value);
    userProfile.restIntervalMinutes = parseInt(document.getElementById('rest-interval').value);
    userProfile.isParent = document.getElementById('parent-mode-toggle').checked;
    
    if (userProfile.isParent) {
        userProfile.childName = document.getElementById('child-name').value;
        userProfile.childDailyGoal = parseInt(document.getElementById('child-daily-goal').value);
    }
    
    try {
        await fetch('/api/profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                userId: userProfile.userId,
                name: userProfile.name,
                isParent: userProfile.isParent,
                dailyGoalMinutes: userProfile.dailyGoalMinutes,
                restIntervalMinutes: userProfile.restIntervalMinutes
            })
        });
        
        showToast('设置保存成功！');
        loadUserProfile();
    } catch (error) {
        showToast('保存失败：' + error.message);
    }
}

function toggleParentMode() {
    const isChecked = document.getElementById('parent-mode-toggle').checked;
    document.getElementById('parent-options').style.display = isChecked ? 'block' : 'none';
}

function updateBadges() {
    const firstBadge = document.getElementById('badge-first');
    const weekBadge = document.getElementById('badge-week');
    const monthBadge = document.getElementById('badge-month');
    const perfectBadge = document.getElementById('badge-perfect');
    
    firstBadge.classList.remove('locked');
}

function setupNavigation() {
    const navBtns = document.querySelectorAll('.nav-btn');
    const pages = document.querySelectorAll('.page');
    
    navBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const pageName = btn.dataset.page;
            
            navBtns.forEach(b => b.classList.remove('active'));
            pages.forEach(p => p.classList.remove('active'));
            
            btn.classList.add('active');
            document.getElementById(`${pageName}-page`).classList.add('active');
            
            if (pageName === 'stats') {
                loadTodayStats();
            } else if (pageName === 'portfolio') {
                loadPortfolio();
            } else if (pageName === 'profile') {
                loadUserProfile();
            }
        });
    });
}

async function init() {
    setupNavigation();
    
    document.getElementById('start-session-btn').addEventListener('click', startSession);
    document.getElementById('end-session-btn').addEventListener('click', endSession);
    captureBtn.addEventListener('click', captureAndSave);
    document.getElementById('save-portfolio-btn').addEventListener('click', openPortfolioModal);
    document.getElementById('cancel-portfolio-btn').addEventListener('click', closePortfolioModal);
    document.getElementById('confirm-portfolio-btn').addEventListener('click', saveToPortfolio);
    
    document.getElementById('refresh-history-btn').addEventListener('click', loadHistory);
    document.getElementById('refresh-portfolio-btn').addEventListener('click', loadPortfolio);
    document.getElementById('save-settings-btn').addEventListener('click', saveUserProfile);
    document.getElementById('parent-mode-toggle').addEventListener('change', toggleParentMode);
    
    document.getElementById('rest-now-btn').addEventListener('click', takeRest);
    document.getElementById('continue-btn').addEventListener('click', continueWithoutRest);
    
    initPressureDetection();
    
    await loadUserProfile();
    
    try {
        await initPose();
    } catch (error) {
        console.error('初始化失败:', error);
        loadingElement.innerHTML = '<p style="color: #ff6b6b;">摄像头访问失败，请允许摄像头权限</p>';
    }
}

window.deleteRecord = deleteRecord;
window.deletePortfolio = deletePortfolio;
init();
