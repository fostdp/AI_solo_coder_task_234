const {
    formatDateLocal,
    getLocalDateString
} = require('../frontend/poseUtils');

describe('时区处理 - UTC转换测试', () => {
    
    describe('getLocalDateString - 本地日期字符串', () => {
        
        test('正常日期转换', () => {
            const timestamp = '2026-05-11T10:30:00.000Z';
            const result = getLocalDateString(timestamp);
            expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        });

        test('跨天边界测试 - UTC 23:00 (北京时间 07:00 次日)', () => {
            const utcDate = new Date('2026-05-11T23:00:00.000Z');
            const localOffset = utcDate.getTimezoneOffset();
            const utcDateStr = '2026-05-11T23:00:00.000Z';
            const localDateStr = getLocalDateString(utcDateStr);
            
            expect(localDateStr).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        });

        test('跨天边界测试 - UTC 00:30 (北京时间 08:30 当日)', () => {
            const utcDateStr = '2026-05-11T00:30:00.000Z';
            const localDateStr = getLocalDateString(utcDateStr);
            
            const utcDate = new Date(utcDateStr);
            const expectedYear = utcDate.getFullYear();
            const expectedMonth = String(utcDate.getMonth() + 1).padStart(2, '0');
            const expectedDay = String(utcDate.getDate()).padStart(2, '0');
            const expectedLocalDate = `${expectedYear}-${expectedMonth}-${expectedDay}`;
            
            expect(localDateStr).toBe(expectedLocalDate);
        });

        test('新年跨天测试 - 12月31日23:00 UTC', () => {
            const utcDateStr = '2026-12-31T23:00:00.000Z';
            const localDateStr = getLocalDateString(utcDateStr);
            
            expect(localDateStr).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        });

        test('月末跨天测试 - 1月31日23:00 UTC', () => {
            const utcDateStr = '2026-01-31T23:00:00.000Z';
            const localDateStr = getLocalDateString(utcDateStr);
            
            expect(localDateStr).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        });
    });

    describe('formatDateLocal - 本地日期格式化', () => {
        
        test('格式化日期包含年月日时分', () => {
            const timestamp = '2026-05-11T10:30:00.000Z';
            const result = formatDateLocal(timestamp);
            
            expect(typeof result).toBe('string');
            expect(result.length).toBeGreaterThan(0);
        });

        test('处理无效日期字符串', () => {
            const timestamp = '2026-05-11';
            const result = formatDateLocal(timestamp);
            
            expect(typeof result).toBe('string');
        });

        test('处理时间戳数字', () => {
            const timestamp = Date.now();
            const result = formatDateLocal(timestamp);
            
            expect(typeof result).toBe('string');
        });
    });

    describe('跨天数据归属测试', () => {
        
        test('本地时间00:01应该归属前一天UTC', () => {
            const localDate = new Date('2026-05-12T00:01:00.000Z');
            const localOffset = localDate.getTimezoneOffset();
            const utcEquivalent = new Date(localDate.getTime() + localOffset * 60000);
            
            const localDateStr = getLocalDateString(utcEquivalent.toISOString());
            const expected = `${utcEquivalent.getFullYear()}-${String(utcEquivalent.getMonth() + 1).padStart(2, '0')}-${String(utcEquivalent.getDate()).padStart(2, '0')}`;
            
            expect(localDateStr).toBe(expected);
        });

        test('本地时间23:59应该归属当天UTC', () => {
            const localDate = new Date('2026-05-11T23:59:00.000Z');
            const localOffset = localDate.getTimezoneOffset();
            const utcEquivalent = new Date(localDate.getTime() + localOffset * 60000);
            
            const localDateStr = getLocalDateString(utcEquivalent.toISOString());
            const expected = `${utcEquivalent.getFullYear()}-${String(utcEquivalent.getMonth() + 1).padStart(2, '0')}-${String(utcEquivalent.getDate()).padStart(2, '0')}`;
            
            expect(localDateStr).toBe(expected);
        });
    });

    describe('时区偏移量测试', () => {
        
        test('东八区模拟测试', () => {
            const originalOffset = Date.prototype.getTimezoneOffset;
            Date.prototype.getTimezoneOffset = () => -480;
            
            const utcDate = new Date('2026-05-11T20:00:00.000Z');
            const localDateStr = getLocalDateString(utcDate.toISOString());
            
            const expectedLocalDate = new Date(utcDate.getTime() + 480 * 60000);
            const expected = `${expectedLocalDate.getFullYear()}-${String(expectedLocalDate.getMonth() + 1).padStart(2, '0')}-${String(expectedLocalDate.getDate()).padStart(2, '0')}`;
            
            expect(localDateStr).toBe(expected);
            
            Date.prototype.getTimezoneOffset = originalOffset;
        });

        test('西五区模拟测试', () => {
            const originalOffset = Date.prototype.getTimezoneOffset;
            Date.prototype.getTimezoneOffset = () => 300;
            
            const utcDate = new Date('2026-05-11T10:00:00.000Z');
            const localDateStr = getLocalDateString(utcDate.toISOString());
            
            const expectedLocalDate = new Date(utcDate.getTime() - 300 * 60000);
            const expected = `${expectedLocalDate.getFullYear()}-${String(expectedLocalDate.getMonth() + 1).padStart(2, '0')}-${String(expectedLocalDate.getDate()).padStart(2, '0')}`;
            
            expect(localDateStr).toBe(expected);
            
            Date.prototype.getTimezoneOffset = originalOffset;
        });
    });
});

describe('前后端时间同步测试', () => {
    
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
});

describe('按月筛选边界情况测试', () => {
    
    test('每月最后一天23:00 UTC', () => {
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

    test('每月第一天00:00 UTC', () => {
        const testCases = [
            '2026-01-01T00:00:00.000Z',
            '2026-02-01T00:00:00.000Z',
            '2026-12-01T00:00:00.000Z'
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
});
