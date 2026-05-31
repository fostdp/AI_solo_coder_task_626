export class ReservoirRenderer {
    constructor(canvas) {
        this.animationId = null;
        this.canvas = canvas;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            throw new Error('无法获取Canvas 2D上下文');
        }
        this.ctx = ctx;
        this.width = canvas.width;
        this.height = canvas.height;
    }
    clear() {
        this.ctx.clearRect(0, 0, this.width, this.height);
    }
    drawReservoir(physics, params) {
        this.clear();
        const padding = 60;
        const reservoirTop = padding + 40;
        const reservoirBottom = this.height - padding - 40;
        const reservoirHeight = reservoirBottom - reservoirTop;
        const reservoirLeft = padding + 80;
        const reservoirRight = this.width - padding;
        const reservoirWidth = reservoirRight - reservoirLeft;
        this.drawWellbore(reservoirLeft, reservoirTop, reservoirBottom, padding);
        this.drawHydrateLayer(physics.grid, reservoirLeft, reservoirTop, reservoirWidth, reservoirHeight);
        this.drawDissociationFront(physics, reservoirLeft, reservoirTop, reservoirWidth, reservoirHeight);
        this.drawLabels(reservoirLeft, reservoirRight, reservoirTop, reservoirBottom, padding, params);
        this.drawSaturationScale(padding, reservoirTop, reservoirBottom);
    }
    drawWellbore(left, top, bottom, _padding) {
        const ctx = this.ctx;
        const wellWidth = 40;
        const wellX = left - wellWidth - 10;
        ctx.fillStyle = '#2c3e50';
        ctx.fillRect(wellX, top - 20, wellWidth, bottom - top + 40);
        const wellheadX = wellX + wellWidth / 2;
        ctx.fillStyle = '#34495e';
        ctx.fillRect(wellX - 15, top - 50, wellWidth + 30, 30);
        ctx.fillStyle = '#e74c3c';
        ctx.beginPath();
        ctx.moveTo(wellheadX, top - 50);
        ctx.lineTo(wellheadX + 15, top - 35);
        ctx.lineTo(wellheadX - 15, top - 35);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ecf0f1';
        ctx.font = '12px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('井筒', wellX + wellWidth / 2, top - 55);
        ctx.fillStyle = '#e74c3c';
        ctx.font = '10px Arial';
        ctx.fillText('↓ 产气', wellX + wellWidth / 2, top + 30);
    }
    drawHydrateLayer(grid, left, top, width, height) {
        const ctx = this.ctx;
        const cellWidth = width / (grid.length - 1);
        for (let i = 0; i < grid.length; i++) {
            const cell = grid[i];
            const x = left + i * cellWidth;
            const saturation = cell.S_h;
            const hue = 180 + saturation * 40;
            const lightness = 30 + saturation * 40;
            ctx.fillStyle = `hsl(${hue}, 60%, ${lightness}%)`;
            ctx.fillRect(x, top, cellWidth + 1, height);
            if (i % 10 === 0) {
                ctx.strokeStyle = 'rgba(255,255,255,0.1)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x, top);
                ctx.lineTo(x, top + height);
                ctx.stroke();
            }
        }
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(left, top - 3, width, 3);
        ctx.fillRect(left, top + height, width, 3);
    }
    drawDissociationFront(physics, left, top, width, height) {
        const ctx = this.ctx;
        const frontX = left + (physics.dissociationFront / physics.params.reservoirLength) * width;
        if (physics.dissociationFront > 0) {
            const gradient = ctx.createLinearGradient(left, 0, frontX, 0);
            gradient.addColorStop(0, 'rgba(255, 107, 53, 0.3)');
            gradient.addColorStop(1, 'rgba(255, 107, 53, 0)');
            ctx.fillStyle = gradient;
            ctx.fillRect(left, top, frontX - left, height);
            ctx.strokeStyle = '#ff6b35';
            ctx.lineWidth = 3;
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(frontX, top);
            ctx.lineTo(frontX, top + height);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = '#ff6b35';
            ctx.font = 'bold 14px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('分解前缘', frontX, top - 10);
        }
    }
    drawLabels(left, right, top, bottom, _padding, params) {
        const ctx = this.ctx;
        ctx.fillStyle = '#2c3e50';
        ctx.font = '14px Arial';
        ctx.textAlign = 'left';
        ctx.fillText('水合物储层', left, top - 25);
        ctx.textAlign = 'center';
        ctx.font = '12px Arial';
        ctx.fillStyle = '#7f8c8d';
        for (let i = 0; i <= 10; i++) {
            const x = left + (i / 10) * (right - left);
            const distance = (i / 10) * params.reservoirLength;
            ctx.fillText(distance.toFixed(0) + 'm', x, bottom + 20);
            ctx.strokeStyle = 'rgba(0,0,0,0.1)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, bottom);
            ctx.lineTo(x, bottom + 5);
            ctx.stroke();
        }
        ctx.save();
        ctx.translate(20, (top + bottom) / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#7f8c8d';
        ctx.font = '12px Arial';
        ctx.fillText('深度方向', 0, 0);
        ctx.restore();
        ctx.fillStyle = '#7f8c8d';
        ctx.textAlign = 'center';
        ctx.fillText('井筒距离 (m)', (left + right) / 2, bottom + 40);
    }
    drawSaturationScale(_padding, top, bottom) {
        const ctx = this.ctx;
        const scaleWidth = 25;
        const scaleX = this.width - 50;
        const scaleHeight = bottom - top;
        const gradient = ctx.createLinearGradient(0, top, 0, bottom);
        gradient.addColorStop(0, '#87ceeb');
        gradient.addColorStop(1, '#4a90a4');
        ctx.fillStyle = gradient;
        ctx.fillRect(scaleX, top, scaleWidth, scaleHeight);
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 1;
        ctx.strokeRect(scaleX, top, scaleWidth, scaleHeight);
        ctx.fillStyle = '#2c3e50';
        ctx.font = '11px Arial';
        ctx.textAlign = 'left';
        ctx.fillText('S_h=100%', scaleX + scaleWidth + 5, top + 10);
        ctx.fillText('S_h=0%', scaleX + scaleWidth + 5, bottom);
    }
    drawRateChart(canvas, history) {
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return;
        const width = canvas.width;
        const height = canvas.height;
        const padding = { top: 20, right: 20, bottom: 30, left: 60 };
        const chartWidth = width - padding.left - padding.right;
        const chartHeight = height - padding.top - padding.bottom;
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = '#fafafa';
        ctx.fillRect(0, 0, width, height);
        const maxRate = Math.max(...history.gasRates, ...history.waterRates, 1) * 1.1;
        const maxTime = Math.max(...history.times, 1);
        ctx.strokeStyle = '#e0e0e0';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 5; i++) {
            const y = padding.top + (i / 5) * chartHeight;
            ctx.beginPath();
            ctx.moveTo(padding.left, y);
            ctx.lineTo(width - padding.right, y);
            ctx.stroke();
            ctx.fillStyle = '#666';
            ctx.font = '10px Arial';
            ctx.textAlign = 'right';
            ctx.fillText((maxRate * (1 - i / 5)).toFixed(0), padding.left - 5, y + 3);
        }
        for (let i = 0; i <= 5; i++) {
            const x = padding.left + (i / 5) * chartWidth;
            ctx.beginPath();
            ctx.moveTo(x, padding.top);
            ctx.lineTo(x, height - padding.bottom);
            ctx.stroke();
            ctx.fillStyle = '#666';
            ctx.textAlign = 'center';
            ctx.fillText((maxTime * i / 5).toFixed(1) + 'h', x, height - padding.bottom + 15);
        }
        if (history.times.length > 1) {
            ctx.strokeStyle = '#e74c3c';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i < history.times.length; i++) {
                const x = padding.left + (history.times[i] / maxTime) * chartWidth;
                const y = padding.top + (1 - history.gasRates[i] / maxRate) * chartHeight;
                if (i === 0)
                    ctx.moveTo(x, y);
                else
                    ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.strokeStyle = '#3498db';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i < history.times.length; i++) {
                const x = padding.left + (history.times[i] / maxTime) * chartWidth;
                const y = padding.top + (1 - history.waterRates[i] / maxRate) * chartHeight;
                if (i === 0)
                    ctx.moveTo(x, y);
                else
                    ctx.lineTo(x, y);
            }
            ctx.stroke();
        }
        ctx.fillStyle = '#e74c3c';
        ctx.fillRect(padding.left, padding.top - 15, 10, 10);
        ctx.fillStyle = '#333';
        ctx.font = '10px Arial';
        ctx.textAlign = 'left';
        ctx.fillText('产气速率 (m³/d)', padding.left + 15, padding.top - 6);
        ctx.fillStyle = '#3498db';
        ctx.fillRect(padding.left + 120, padding.top - 15, 10, 10);
        ctx.fillStyle = '#333';
        ctx.fillText('产水速率 (m³/d)', padding.left + 135, padding.top - 6);
    }
    drawCumChart(canvas, history) {
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return;
        const width = canvas.width;
        const height = canvas.height;
        const padding = { top: 20, right: 20, bottom: 30, left: 60 };
        const chartWidth = width - padding.left - padding.right;
        const chartHeight = height - padding.top - padding.bottom;
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = '#fafafa';
        ctx.fillRect(0, 0, width, height);
        const maxCum = Math.max(...history.cumGas, ...history.cumWater, 1) * 1.1;
        const maxTime = Math.max(...history.times, 1);
        ctx.strokeStyle = '#e0e0e0';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 5; i++) {
            const y = padding.top + (i / 5) * chartHeight;
            ctx.beginPath();
            ctx.moveTo(padding.left, y);
            ctx.lineTo(width - padding.right, y);
            ctx.stroke();
            ctx.fillStyle = '#666';
            ctx.font = '10px Arial';
            ctx.textAlign = 'right';
            ctx.fillText((maxCum * (1 - i / 5)).toFixed(0), padding.left - 5, y + 3);
        }
        for (let i = 0; i <= 5; i++) {
            const x = padding.left + (i / 5) * chartWidth;
            ctx.beginPath();
            ctx.moveTo(x, padding.top);
            ctx.lineTo(x, height - padding.bottom);
            ctx.stroke();
            ctx.fillStyle = '#666';
            ctx.textAlign = 'center';
            ctx.fillText((maxTime * i / 5).toFixed(1) + 'h', x, height - padding.bottom + 15);
        }
        if (history.times.length > 1) {
            ctx.strokeStyle = '#e74c3c';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i < history.times.length; i++) {
                const x = padding.left + (history.times[i] / maxTime) * chartWidth;
                const y = padding.top + (1 - history.cumGas[i] / maxCum) * chartHeight;
                if (i === 0)
                    ctx.moveTo(x, y);
                else
                    ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.strokeStyle = '#3498db';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i < history.times.length; i++) {
                const x = padding.left + (history.times[i] / maxTime) * chartWidth;
                const y = padding.top + (1 - history.cumWater[i] / maxCum) * chartHeight;
                if (i === 0)
                    ctx.moveTo(x, y);
                else
                    ctx.lineTo(x, y);
            }
            ctx.stroke();
        }
        ctx.fillStyle = '#e74c3c';
        ctx.fillRect(padding.left, padding.top - 15, 10, 10);
        ctx.fillStyle = '#333';
        ctx.font = '10px Arial';
        ctx.textAlign = 'left';
        ctx.fillText('累计产气 (m³)', padding.left + 15, padding.top - 6);
        ctx.fillStyle = '#3498db';
        ctx.fillRect(padding.left + 110, padding.top - 15, 10, 10);
        ctx.fillStyle = '#333';
        ctx.fillText('累计产水 (m³)', padding.left + 125, padding.top - 6);
    }
    resize(width, height) {
        this.canvas.width = width;
        this.canvas.height = height;
        this.width = width;
        this.height = height;
    }
}
//# sourceMappingURL=renderer.js.map