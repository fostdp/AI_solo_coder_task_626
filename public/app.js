import { HydrateReservoirCoupled } from './physics.js';
import { ReservoirRenderer } from './renderer.js';
class HydrateSimulationApp {
    constructor() {
        this.params = {
            wellPressure: 5,
            temperature: 15,
            initialSaturation: 40,
            reservoirDepth: 500,
            reservoirThickness: 50,
            porosity: 0.35,
            permeability: 100,
            reservoirLength: 100,
            gridSize: 100,
            lithology: 'sandstone'
        };
        this.physics = null;
        this.renderer = null;
        this.isRunning = false;
        this.isPaused = false;
        this.animationId = null;
        this.currentRunId = null;
        this.eventSource = null;
        this.elements = {};
    }
    init() {
        this.cacheElements();
        this.setupEventListeners();
        this.setupResponsiveLayout();
        this.renderer = new ReservoirRenderer(document.getElementById('reservoirCanvas'));
        this.loadHistory();
        this.updateParams();
        this.drawInitialState();
        this.setupSSEConnection();
    }
    cacheElements() {
        const ids = [
            'wellPressure', 'temperature', 'initialSaturation', 'reservoirDepth',
            'reservoirThickness', 'porosity', 'permeability', 'lithology',
            'pressureValue', 'tempValue', 'saturationValue', 'depthValue',
            'thicknessValue', 'porosityValue', 'permeabilityValue', 'lithologyValue',
            'startBtn', 'pauseBtn', 'resetBtn', 'saveBtn',
            'simTime', 'frontPos', 'gasRate', 'waterRate',
            'cumGas', 'cumWater', 'avgSaturation', 'dissociationRate', 'avgTemperature',
            'historyList', 'simName', 'reservoirCanvas', 'rateChart', 'cumChart',
            'mobileStatus', 'mobileData'
        ];
        ids.forEach(id => {
            this.elements[id] = document.getElementById(id);
        });
    }
    setupEventListeners() {
        const inputElements = [
            'wellPressure', 'temperature', 'initialSaturation',
            'reservoirDepth', 'reservoirThickness', 'porosity', 'permeability'
        ];
        inputElements.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener('input', () => this.updateParams());
            }
        });
        const lithologySelect = document.getElementById('lithology');
        if (lithologySelect) {
            lithologySelect.addEventListener('change', () => {
                this.params.lithology = lithologySelect.value;
                const lithologyNames = {
                    sandstone: '砂岩', shale: '泥岩', limestone: '石灰岩',
                    siltstone: '粉砂岩', coal: '煤岩'
                };
                document.getElementById('lithologyValue').textContent = lithologyNames[lithologySelect.value] || '砂岩';
            });
        }
        document.getElementById('startBtn')?.addEventListener('click', () => this.startSimulation());
        document.getElementById('pauseBtn')?.addEventListener('click', () => this.togglePause());
        document.getElementById('resetBtn')?.addEventListener('click', () => this.resetSimulation());
        document.getElementById('saveBtn')?.addEventListener('click', () => this.saveResults());
        window.addEventListener('resize', () => this.handleResize());
    }
    setupResponsiveLayout() {
        const handleLayout = () => {
            const width = window.innerWidth;
            const container = document.querySelector('.container');
            if (width < 768) {
                container?.classList.add('mobile-layout');
                container?.classList.remove('tablet-layout', 'desktop-layout');
            }
            else if (width < 1200) {
                container?.classList.add('tablet-layout');
                container?.classList.remove('mobile-layout', 'desktop-layout');
            }
            else {
                container?.classList.add('desktop-layout');
                container?.classList.remove('mobile-layout', 'tablet-layout');
            }
        };
        handleLayout();
        window.addEventListener('resize', handleLayout);
    }
    handleResize() {
        const canvas = document.getElementById('reservoirCanvas');
        if (canvas && this.renderer) {
            const container = canvas.parentElement;
            if (container) {
                const rect = container.getBoundingClientRect();
                const aspectRatio = canvas.height / canvas.width;
                let newWidth = Math.min(rect.width - 40, 900);
                let newHeight = newWidth * aspectRatio;
                if (window.innerWidth < 768) {
                    newWidth = Math.min(window.innerWidth - 32, 900);
                    newHeight = newWidth * 0.6;
                }
                this.renderer.resize(newWidth, newHeight);
                if (this.physics) {
                    this.renderer.drawReservoir(this.physics, this.params);
                }
            }
        }
    }
    updateParams() {
        const getFloat = (id) => {
            const el = document.getElementById(id);
            return parseFloat(el?.value || '0');
        };
        this.params.wellPressure = getFloat('wellPressure');
        this.params.temperature = getFloat('temperature');
        this.params.initialSaturation = getFloat('initialSaturation');
        this.params.reservoirDepth = getFloat('reservoirDepth');
        this.params.reservoirThickness = getFloat('reservoirThickness');
        this.params.porosity = getFloat('porosity');
        this.params.permeability = getFloat('permeability');
        const setText = (id, value) => {
            const el = document.getElementById(id);
            if (el)
                el.textContent = value;
        };
        setText('pressureValue', this.params.wellPressure.toFixed(1));
        setText('tempValue', this.params.temperature.toFixed(1));
        setText('saturationValue', this.params.initialSaturation.toFixed(0));
        setText('depthValue', this.params.reservoirDepth.toFixed(0));
        setText('thicknessValue', this.params.reservoirThickness.toFixed(0));
        setText('porosityValue', this.params.porosity.toFixed(2));
        setText('permeabilityValue', this.params.permeability.toFixed(0));
    }
    startSimulation() {
        if (this.isRunning && !this.isPaused)
            return;
        if (!this.physics || this.isPaused) {
            if (!this.physics) {
                this.physics = new HydrateReservoirCoupled(this.params);
            }
            this.isRunning = true;
            this.isPaused = false;
            const pauseBtn = document.getElementById('pauseBtn');
            if (pauseBtn)
                pauseBtn.textContent = '⏸ 暂停';
            this.runSimulation();
        }
        else {
            this.physics = new HydrateReservoirCoupled(this.params);
            this.isRunning = true;
            this.runSimulation();
        }
    }
    togglePause() {
        if (!this.isRunning)
            return;
        this.isPaused = !this.isPaused;
        const pauseBtn = document.getElementById('pauseBtn');
        if (this.isPaused) {
            if (pauseBtn)
                pauseBtn.textContent = '▶ 继续';
            if (this.animationId) {
                cancelAnimationFrame(this.animationId);
                this.animationId = null;
            }
        }
        else {
            if (pauseBtn)
                pauseBtn.textContent = '⏸ 暂停';
            this.runSimulation();
        }
    }
    resetSimulation() {
        this.isRunning = false;
        this.isPaused = false;
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
        this.physics = null;
        const pauseBtn = document.getElementById('pauseBtn');
        if (pauseBtn)
            pauseBtn.textContent = '⏸ 暂停';
        this.drawInitialState();
        this.updateDisplayValues({
            time: 0,
            front: 0,
            gasRate: 0,
            waterRate: 0,
            cumGas: 0,
            cumWater: 0,
            avgSat: this.params.initialSaturation,
            dissRate: 0
        });
        const rateCanvas = document.getElementById('rateChart');
        const cumCanvas = document.getElementById('cumChart');
        if (this.renderer) {
            this.renderer.drawRateChart(rateCanvas, {
                times: [0], gasRates: [0], waterRates: [0],
                cumGas: [0], cumWater: [0], fronts: [0], avgTemps: [this.params.temperature]
            });
            this.renderer.drawCumChart(cumCanvas, {
                times: [0], gasRates: [0], waterRates: [0],
                cumGas: [0], cumWater: [0], fronts: [0], avgTemps: [this.params.temperature]
            });
        }
    }
    runSimulation() {
        if (!this.isRunning || this.isPaused || !this.physics)
            return;
        for (let i = 0; i < 5; i++) {
            this.physics.step();
        }
        const data = {
            time: this.physics.time,
            front: this.physics.dissociationFront,
            gasRate: this.physics.gasRate,
            waterRate: this.physics.waterRate,
            cumGas: this.physics.cumulativeGas,
            cumWater: this.physics.cumulativeWater,
            avgSat: this.physics.getAverageSaturation(),
            dissRate: this.physics.dissociationRate,
            avgT: this.physics.getAverageTemperature()
        };
        if (this.renderer) {
            this.renderer.drawReservoir(this.physics, this.params);
            const rateCanvas = document.getElementById('rateChart');
            const cumCanvas = document.getElementById('cumChart');
            this.renderer.drawRateChart(rateCanvas, this.physics.history);
            this.renderer.drawCumChart(cumCanvas, this.physics.history);
        }
        this.updateDisplayValues(data);
        this.updateMobileDisplay(data);
        this.broadcastToSSE(data);
        this.animationId = requestAnimationFrame(() => this.runSimulation());
    }
    drawInitialState() {
        const canvas = document.getElementById('reservoirCanvas');
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const padding = 60;
        const reservoirTop = padding + 40;
        const reservoirBottom = canvas.height - padding - 40;
        const reservoirHeight = reservoirBottom - reservoirTop;
        const reservoirLeft = padding + 80;
        const reservoirRight = canvas.width - padding;
        const reservoirWidth = reservoirRight - reservoirLeft;
        ctx.fillStyle = '#2c3e50';
        const wellWidth = 40;
        const wellX = reservoirLeft - wellWidth - 10;
        ctx.fillRect(wellX, reservoirTop - 20, wellWidth, reservoirBottom - reservoirTop + 40);
        const wellheadX = wellX + wellWidth / 2;
        ctx.fillStyle = '#34495e';
        ctx.fillRect(wellX - 15, reservoirTop - 50, wellWidth + 30, 30);
        ctx.fillStyle = '#e74c3c';
        ctx.beginPath();
        ctx.moveTo(wellheadX, reservoirTop - 50);
        ctx.lineTo(wellheadX + 15, reservoirTop - 35);
        ctx.lineTo(wellheadX - 15, reservoirTop - 35);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ecf0f1';
        ctx.font = '12px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('井筒', wellX + wellWidth / 2, reservoirTop - 55);
        const saturation = this.params.initialSaturation / 100;
        const hue = 180 + saturation * 40;
        const lightness = 30 + saturation * 40;
        ctx.fillStyle = `hsl(${hue}, 60%, ${lightness}%)`;
        ctx.fillRect(reservoirLeft, reservoirTop, reservoirWidth, reservoirHeight);
        for (let i = 0; i <= this.params.gridSize; i++) {
            if (i % 10 === 0) {
                const x = reservoirLeft + (i / this.params.gridSize) * reservoirWidth;
                ctx.strokeStyle = 'rgba(255,255,255,0.1)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x, reservoirTop);
                ctx.lineTo(x, reservoirBottom);
                ctx.stroke();
            }
        }
        ctx.fillStyle = '#2c3e50';
        ctx.font = '14px Arial';
        ctx.textAlign = 'left';
        ctx.fillText('水合物储层', reservoirLeft, reservoirTop - 25);
        ctx.textAlign = 'center';
        ctx.font = '12px Arial';
        ctx.fillStyle = '#7f8c8d';
        for (let i = 0; i <= 10; i++) {
            const x = reservoirLeft + (i / 10) * reservoirWidth;
            const distance = (i / 10) * this.params.reservoirLength;
            ctx.fillText(distance.toFixed(0) + 'm', x, reservoirBottom + 20);
        }
        ctx.save();
        ctx.translate(20, (reservoirTop + reservoirBottom) / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.fillText('深度方向', 0, 0);
        ctx.restore();
        ctx.fillText('井筒距离 (m)', (reservoirLeft + reservoirRight) / 2, reservoirBottom + 40);
        const scaleWidth = 25;
        const scaleX = reservoirRight + 10;
        const scaleHeight = reservoirBottom - reservoirTop;
        const gradient = ctx.createLinearGradient(0, reservoirTop, 0, reservoirBottom);
        gradient.addColorStop(0, '#87ceeb');
        gradient.addColorStop(1, '#4a90a4');
        ctx.fillStyle = gradient;
        ctx.fillRect(scaleX, reservoirTop, scaleWidth, scaleHeight);
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 1;
        ctx.strokeRect(scaleX, reservoirTop, scaleWidth, scaleHeight);
        ctx.fillStyle = '#2c3e50';
        ctx.font = '11px Arial';
        ctx.textAlign = 'left';
        ctx.fillText('S_h=100%', scaleX + scaleWidth + 5, reservoirTop + 10);
        ctx.fillText('S_h=0%', scaleX + scaleWidth + 5, reservoirBottom);
        const rateCanvas = document.getElementById('rateChart');
        const cumCanvas = document.getElementById('cumChart');
        const emptyHistory = {
            times: [0], gasRates: [0], waterRates: [0],
            cumGas: [0], cumWater: [0], fronts: [0], avgTemps: [this.params.temperature]
        };
        if (this.renderer) {
            this.renderer.drawRateChart(rateCanvas, emptyHistory);
            this.renderer.drawCumChart(cumCanvas, emptyHistory);
        }
    }
    updateDisplayValues(data) {
        const setText = (id, value) => {
            const el = document.getElementById(id);
            if (el)
                el.textContent = value;
        };
        setText('simTime', data.time.toFixed(2) + ' 小时');
        setText('frontPos', data.front.toFixed(2) + ' m');
        setText('gasRate', data.gasRate.toFixed(2) + ' m³/d');
        setText('waterRate', data.waterRate.toFixed(2) + ' m³/d');
        setText('cumGas', data.cumGas.toFixed(2) + ' m³');
        setText('cumWater', data.cumWater.toFixed(2) + ' m³');
        setText('avgSaturation', data.avgSat.toFixed(2) + '%');
        setText('dissociationRate', data.dissRate.toFixed(4) + ' kg/(s·m³)');
        if (data.avgT !== undefined) {
            setText('avgTemperature', data.avgT.toFixed(2) + ' °C');
        }
    }
    updateMobileDisplay(data) {
        const mobileStatus = document.getElementById('mobileStatus');
        const mobileData = document.getElementById('mobileData');
        if (mobileStatus) {
            const statusClass = this.isPaused ? 'status-paused' : 'status-running';
            mobileStatus.className = `mobile-status ${statusClass}`;
            mobileStatus.textContent = this.isPaused ? '已暂停' : '运行中';
        }
        if (mobileData && window.innerWidth < 768) {
            mobileData.innerHTML = `
        <div class="mobile-data-row">
          <span class="mobile-data-label">产气:</span>
          <span class="mobile-data-value">${data.gasRate.toFixed(1)} m³/d</span>
        </div>
        <div class="mobile-data-row">
          <span class="mobile-data-label">前缘:</span>
          <span class="mobile-data-value">${data.front.toFixed(1)} m</span>
        </div>
        <div class="mobile-data-row">
          <span class="mobile-data-label">累计:</span>
          <span class="mobile-data-value">${data.cumGas.toFixed(1)} m³</span>
        </div>
        <div class="mobile-data-row">
          <span class="mobile-data-label">温度:</span>
          <span class="mobile-data-value">${(data.avgT || 15).toFixed(1)} °C</span>
        </div>
      `;
        }
    }
    setupSSEConnection() {
        if (typeof EventSource !== 'undefined') {
            this.eventSource = new EventSource('/api/stream');
            this.eventSource.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    this.updateMobileDisplay({
                        time: data.timestamp,
                        front: data.dissociationFront,
                        gasRate: data.gasRate,
                        waterRate: data.waterRate,
                        cumGas: data.cumulativeGas,
                        cumWater: data.cumulativeWater,
                        avgSat: data.avgSaturation,
                        dissRate: 0,
                        avgT: data.avgTemperature
                    });
                }
                catch (e) {
                    console.log('SSE消息解析失败');
                }
            };
            this.eventSource.onerror = () => {
                console.log('SSE连接断开');
                this.eventSource?.close();
            };
        }
    }
    broadcastToSSE(data) {
        const mobileData = {
            timestamp: Date.now(),
            gasRate: data.gasRate,
            waterRate: data.waterRate,
            cumulativeGas: data.cumGas,
            cumulativeWater: data.cumWater,
            dissociationFront: data.front,
            avgTemperature: data.avgT || this.params.temperature,
            avgSaturation: data.avgSat,
            status: this.isPaused ? 'paused' : 'running'
        };
        fetch('/api/broadcast', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(mobileData)
        }).catch(() => { });
    }
    async saveResults() {
        if (!this.physics) {
            alert('请先运行模拟');
            return;
        }
        const simNameInput = document.getElementById('simName');
        const name = simNameInput?.value || '未命名模拟';
        try {
            const runResponse = await fetch('/api/runs', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name,
                    bottom_hole_pressure: this.params.wellPressure,
                    formation_temperature: this.params.temperature,
                    initial_hydrate_saturation: this.params.initialSaturation,
                    reservoir_depth: this.params.reservoirDepth,
                    reservoir_thickness: this.params.reservoirThickness,
                    porosity: this.params.porosity,
                    permeability: this.params.permeability,
                    lithology: this.params.lithology
                })
            });
            const runData = await runResponse.json();
            this.currentRunId = runData.id;
            const snapshots = this.physics.getSnapshots();
            const profiles = this.physics.getProfiles();
            const saturation_profiles = this.physics.getFullSaturationProfiles();
            await fetch('/api/snapshots', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    run_id: this.currentRunId,
                    snapshots,
                    profiles,
                    saturation_profiles
                })
            });
            alert('保存成功！');
            this.loadHistory();
        }
        catch (error) {
            console.error('保存失败:', error);
            alert('保存失败: ' + error.message);
        }
    }
    async loadHistory() {
        try {
            const response = await fetch('/api/runs');
            const runs = await response.json();
            const historyList = document.getElementById('historyList');
            if (!historyList)
                return;
            historyList.innerHTML = '';
            runs.forEach((run) => {
                const item = document.createElement('div');
                item.className = 'history-item';
                item.innerHTML = `
          <div class="history-info">
            <span class="history-name">${run.name}</span>
            <span class="history-date">${new Date(run.created_at).toLocaleString('zh-CN')}</span>
          </div>
          <div class="history-params">
            P: ${run.bottom_hole_pressure}MPa | T: ${run.formation_temperature}°C | S_h: ${run.initial_hydrate_saturation}%
          </div>
          <button class="btn btn-sm btn-danger" onclick="window.deleteRun(${run.id})">删除</button>
        `;
                historyList.appendChild(item);
            });
        }
        catch (error) {
            console.error('加载历史失败:', error);
        }
    }
    async deleteRun(id) {
        if (!confirm('确定删除此模拟记录？'))
            return;
        try {
            await fetch(`/api/runs/${id}`, { method: 'DELETE' });
            this.loadHistory();
        }
        catch (error) {
            console.error('删除失败:', error);
        }
    }
}
const app = new HydrateSimulationApp();
window.deleteRun = (id) => app.deleteRun(id);
window.onload = () => app.init();
//# sourceMappingURL=app.js.map