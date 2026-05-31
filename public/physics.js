export class PhaseEquilibrium {
    static calculateEquilibriumPressure(T) {
        const P = 2.5 * Math.exp(0.09585 * T);
        return Math.min(P, 50);
    }
    static calculateEquilibriumTemperature(P) {
        return Math.log(P / 2.5) / 0.09585;
    }
    static calculateDrivingForce(cell) {
        const P_eq = this.calculateEquilibriumPressure(cell.T);
        return Math.max(0, P_eq - cell.P_h);
    }
}
export class RelativePermeability {
    constructor(params = {}) {
        this.S_wc = params.S_wc ?? 0.1;
        this.S_gr = params.S_gr ?? 0.05;
        this.S_hr = params.S_hr ?? 0.05;
        this.n_w = params.n_w ?? 4;
        this.n_g = params.n_g ?? 3;
        this.n_h = params.n_h ?? 2;
    }
    normalizeSaturation(S, S_min, S_max) {
        return Math.max(0, Math.min(1, (S - S_min) / (S_max - S_min)));
    }
    calculateWaterKr(S_w, S_h = 0) {
        const S_eff = this.normalizeSaturation(S_w, this.S_wc, 1 - this.S_gr - S_h - this.S_hr);
        return Math.pow(S_eff, this.n_w);
    }
    calculateGasKr(S_g, S_h = 0) {
        const S_eff = this.normalizeSaturation(S_g, this.S_gr, 1 - this.S_wc - S_h - this.S_hr);
        return Math.pow(S_eff, this.n_g) * Math.pow(1 - S_eff, 2);
    }
    calculateHydratePermeabilityReduction(S_h) {
        const S_h_eff = Math.min(1, S_h * 2.5);
        const k_reduction = Math.pow(1 - S_h_eff, 2);
        return Math.max(0.01, k_reduction);
    }
    calculateTotalMobility(cell, isGas, absPermeability) {
        const k_r = isGas
            ? this.calculateGasKr(cell.S_g, cell.S_h)
            : this.calculateWaterKr(cell.S_w, cell.S_h);
        const k_h = this.calculateHydratePermeabilityReduction(cell.S_h);
        return absPermeability * k_r * k_h;
    }
}
export class ThermalConductivity {
    constructor(lithology = 'sandstone') {
        this.lithology = lithology;
        this.setLithologyProperties(lithology);
    }
    setLithologyProperties(lithology) {
        const props = ThermalConductivity.LITHOLOGY_PROPERTIES[lithology]
            ?? ThermalConductivity.LITHOLOGY_PROPERTIES.sandstone;
        Object.assign(this, props);
    }
    calculateEffectiveConductivity(phi, S_w, S_g, S_h) {
        const lambda_w = 0.6;
        const lambda_g = 0.026;
        const lambda_h = 0.5;
        const totalS = S_w + S_g + S_h + 1e-10;
        const lambda_fluid = Math.pow(Math.pow(lambda_w, S_w) * Math.pow(lambda_g, S_g) * Math.pow(lambda_h, S_h), 1 / totalS);
        const lambda_eff = Math.pow(this.lambda_s, 1 - phi) * Math.pow(lambda_fluid, phi);
        return lambda_eff;
    }
    calculateVolumetricHeatCapacity(phi, S_w, S_g, S_h) {
        const rho_w = 1000;
        const rho_g = 1.8;
        const rho_h = 910;
        const c_w = 4186;
        const c_g = 1005;
        const c_h = 2000;
        const rhoC_s = this.rho_s * this.c_s * (1 - phi);
        const rhoC_w = rho_w * c_w * phi * S_w;
        const rhoC_g = rho_g * c_g * phi * S_g;
        const rhoC_h = rho_h * c_h * phi * S_h;
        return rhoC_s + rhoC_w + rhoC_g + rhoC_h;
    }
    calculateThermalDiffusivity(phi, S_w, S_g, S_h) {
        const lambda_eff = this.calculateEffectiveConductivity(phi, S_w, S_g, S_h);
        const rhoC = this.calculateVolumetricHeatCapacity(phi, S_w, S_g, S_h);
        return lambda_eff / rhoC;
    }
}
ThermalConductivity.LITHOLOGY_PROPERTIES = {
    sandstone: { lambda_s: 2.8, rho_s: 2650, c_s: 830, name: '砂岩' },
    shale: { lambda_s: 1.8, rho_s: 2700, c_s: 790, name: '泥岩' },
    limestone: { lambda_s: 3.2, rho_s: 2710, c_s: 820, name: '石灰岩' },
    siltstone: { lambda_s: 2.2, rho_s: 2680, c_s: 810, name: '粉砂岩' },
    coal: { lambda_s: 0.8, rho_s: 1300, c_s: 1200, name: '煤岩' }
};
export class DissociationKinetics {
    constructor(params = {}) {
        this.k0 = params.k0 ?? 0.05;
        this.activationEnergy = params.Ea ?? 80000;
        this.maxRate = params.maxRate ?? 0.5;
    }
    calculateRate(cell, drivingForce) {
        if (cell.S_h < 0.005 || drivingForce <= 0)
            return 0;
        const rate = this.k0 * cell.S_h * drivingForce;
        return Math.min(rate, this.maxRate);
    }
    calculateMassTransfer(rate, dt, phi) {
        const rho_h = 910;
        return rate * dt * phi * rho_h;
    }
    calculateHeatAbsorption(massDissociated) {
        const deltaH = 54000;
        return massDissociated * deltaH / 1000;
    }
}
export class FlowField {
    constructor(params, relPerm) {
        this.mu_g = 1.8e-5;
        this.mu_w = 1e-3;
        this.params = params;
        this.relPerm = relPerm;
        this.K_abs = params.permeability * 9.869e-16;
    }
    calculateFlux(grid, i, isGas) {
        if (i === 0)
            return 0;
        const dx = this.params.reservoirLength / this.params.gridSize;
        const dP = (grid[i].P_h - grid[i - 1].P_h) * 1e6;
        const mu = isGas ? this.mu_g : this.mu_w;
        const k_upwind = grid[i].S_g > grid[i - 1].S_g ? grid[i] : grid[i - 1];
        const mobility = this.relPerm.calculateTotalMobility(k_upwind, isGas, this.K_abs) / mu;
        return -mobility * (dP / dx);
    }
    calculateProductionRate(grid) {
        const dx = this.params.reservoirLength / this.params.gridSize;
        const pressure_grad = (grid[1].P_h - grid[0].P_h) / dx * 1e6;
        const thickness = this.params.reservoirThickness;
        const k_r_hydrate = this.relPerm.calculateHydratePermeabilityReduction(grid[0].S_h);
        const gas_mobility = this.K_abs * k_r_hydrate / this.mu_g;
        const water_mobility = this.K_abs * k_r_hydrate / this.mu_w;
        return {
            gas: Math.max(0, gas_mobility * pressure_grad * thickness * 86400),
            water: Math.max(0, water_mobility * pressure_grad * thickness * 86400 * 0.3)
        };
    }
    updatePressure(grid, dt) {
        const dx = this.params.reservoirLength / this.params.gridSize;
        const phi = this.params.porosity;
        const pressure_cond = this.K_abs / (this.mu_w * dx * dx) * phi * 100;
        const newPressures = grid.map(c => c.P_h);
        for (let i = 1; i < this.params.gridSize; i++) {
            const dP_left = grid[i].P_h - grid[i - 1].P_h;
            const dP_right = grid[i + 1].P_h - grid[i].P_h;
            const avgK_left = (grid[i].k_r + grid[i - 1].k_r) / 2;
            const avgK_right = (grid[i].k_r + grid[i + 1].k_r) / 2;
            const dPdt = pressure_cond * (avgK_right * dP_right - avgK_left * dP_left);
            newPressures[i] = grid[i].P_h + dPdt * dt * 0.1;
        }
        for (let i = 1; i < this.params.gridSize; i++) {
            grid[i].P_h = newPressures[i];
        }
        grid[0].P_h = this.params.wellPressure;
    }
}
export class ThermalField {
    constructor(params, thermalCond) {
        this.params = params;
        this.thermalCond = thermalCond;
    }
    updateTemperature(grid, dt, _totalHeatAbsorbed) {
        const dx = this.params.reservoirLength / this.params.gridSize;
        const phi = this.params.porosity;
        const newTemps = grid.map(c => c.T);
        for (let i = 1; i < this.params.gridSize; i++) {
            const alpha_t = this.thermalCond.calculateThermalDiffusivity(phi, grid[i].S_w, grid[i].S_g, grid[i].S_h);
            const fourier = alpha_t * dt / (dx * dx);
            const d2T = grid[i + 1].T - 2 * grid[i].T + grid[i - 1].T;
            newTemps[i] = grid[i].T + fourier * d2T;
        }
        for (let i = 0; i <= this.params.gridSize; i++) {
            if (grid[i].dissociationRate > 0) {
                const rhoC = this.thermalCond.calculateVolumetricHeatCapacity(phi, grid[i].S_w, grid[i].S_g, grid[i].S_h);
                const heatSink = grid[i].dissociationRate * 54000 * 910 / rhoC;
                newTemps[i] = Math.max(0, newTemps[i] - heatSink * dt * 0.1);
            }
        }
        for (let i = 0; i <= this.params.gridSize; i++) {
            grid[i].T = newTemps[i];
        }
    }
}
export class HydrateReservoirCoupled {
    constructor(params) {
        this.params = {
            ...params,
            lithology: params.lithology ?? 'sandstone'
        };
        this.relPerm = new RelativePermeability(params.relPermParams ?? {});
        this.thermalCond = new ThermalConductivity(params.lithology ?? 'sandstone');
        this.kinetics = new DissociationKinetics(params.kineticsParams ?? {});
        this.flowField = new FlowField(this.params, this.relPerm);
        this.thermalField = new ThermalField(this.params, this.thermalCond);
        this.grid = [];
        this.time = 0;
        this.dt = 0.01;
        this.cumulativeGas = 0;
        this.cumulativeWater = 0;
        this.gasRate = 0;
        this.waterRate = 0;
        this.dissociationRate = 0;
        this.dissociationFront = 0;
        this.history = {
            gasRates: [],
            waterRates: [],
            cumGas: [],
            cumWater: [],
            times: [],
            fronts: [],
            avgTemps: []
        };
        this.snapshotProfiles = [];
        this.initGrid();
    }
    initGrid() {
        const { gridSize, reservoirLength, initialSaturation, temperature, wellPressure } = this.params;
        this.grid = [];
        const P_eq = PhaseEquilibrium.calculateEquilibriumPressure(temperature);
        for (let i = 0; i <= gridSize; i++) {
            const x = (i / gridSize) * reservoirLength;
            const normalizedX = x / reservoirLength;
            const P_h = wellPressure + (P_eq - wellPressure) * normalizedX;
            this.grid.push({
                x,
                P_h,
                S_h: initialSaturation / 100,
                S_g: 0,
                S_w: 1 - (initialSaturation / 100),
                T: temperature,
                k_d: 0,
                dissociationRate: 0,
                k_r: 1
            });
        }
        this.grid[0].P_h = this.params.wellPressure;
    }
    solveHydrateKinetics() {
        let totalDissociation = 0;
        let totalHeatAbsorbed = 0;
        const phi = this.params.porosity;
        for (let i = 0; i <= this.params.gridSize; i++) {
            const cell = this.grid[i];
            const drivingForce = PhaseEquilibrium.calculateDrivingForce(cell);
            if (drivingForce > 0 && cell.S_h > 0.005) {
                const rate = this.kinetics.calculateRate(cell, drivingForce);
                cell.dissociationRate = rate;
                const dS_h = -rate * this.dt / 10;
                const dS_g = -dS_h * 0.8;
                const dS_w = -dS_h * 0.2;
                cell.S_h = Math.max(0, cell.S_h + dS_h);
                cell.S_g = Math.min(1 - cell.S_h - 0.01, cell.S_g + dS_g);
                cell.S_w = Math.max(0, 1 - cell.S_h - cell.S_g);
                totalHeatAbsorbed += this.kinetics.calculateHeatAbsorption(this.kinetics.calculateMassTransfer(rate, this.dt, phi));
                totalDissociation += rate;
            }
            else {
                cell.dissociationRate = 0;
            }
            cell.k_r = this.relPerm.calculateHydratePermeabilityReduction(cell.S_h);
        }
        return { totalDissociation, totalHeatAbsorbed };
    }
    updateDissociationFront() {
        let front = 0;
        const thresholdS_h = 0.95 * (this.params.initialSaturation / 100);
        for (let i = 0; i <= this.params.gridSize; i++) {
            if (this.grid[i].S_h >= thresholdS_h) {
                front = this.grid[i].x;
                break;
            }
        }
        if (front === 0 && this.grid[this.params.gridSize].S_h < thresholdS_h) {
            front = this.grid[this.params.gridSize].x;
        }
        this.dissociationFront = front;
    }
    updateHistory() {
        let avgT = 0;
        for (const cell of this.grid)
            avgT += cell.T;
        avgT /= this.grid.length;
        this.history.gasRates.push(this.gasRate);
        this.history.waterRates.push(this.waterRate);
        this.history.cumGas.push(this.cumulativeGas);
        this.history.cumWater.push(this.cumulativeWater);
        this.history.times.push(this.time);
        this.history.fronts.push(this.dissociationFront);
        this.history.avgTemps.push(avgT);
        if (this.history.times.length % 10 === 0) {
            this.snapshotProfiles.push({
                time: this.time,
                profile: this.grid.map(c => ({
                    distance: c.x,
                    S_h: c.S_h,
                    S_g: c.S_g,
                    S_w: c.S_w,
                    P: c.P_h,
                    T: c.T
                }))
            });
        }
        const maxHistory = 500;
        if (this.history.gasRates.length > maxHistory) {
            this.history.gasRates.shift();
            this.history.waterRates.shift();
            this.history.cumGas.shift();
            this.history.cumWater.shift();
            this.history.times.shift();
            this.history.fronts.shift();
            this.history.avgTemps.shift();
        }
        if (this.snapshotProfiles.length > 50) {
            this.snapshotProfiles.shift();
        }
    }
    step() {
        const { totalDissociation, totalHeatAbsorbed } = this.solveHydrateKinetics();
        this.flowField.updatePressure(this.grid, this.dt);
        this.thermalField.updateTemperature(this.grid, this.dt, totalHeatAbsorbed);
        const rates = this.flowField.calculateProductionRate(this.grid);
        this.gasRate = rates.gas;
        this.waterRate = rates.water;
        this.cumulativeGas += this.gasRate * this.dt / 24;
        this.cumulativeWater += this.waterRate * this.dt / 24;
        this.updateDissociationFront();
        this.dissociationRate = totalDissociation / this.params.gridSize;
        this.time += this.dt;
        this.updateHistory();
    }
    getAverageSaturation() {
        let sum = 0;
        for (const cell of this.grid)
            sum += cell.S_h;
        return (sum / this.grid.length) * 100;
    }
    getAverageTemperature() {
        let sum = 0;
        for (const cell of this.grid)
            sum += cell.T;
        return sum / this.grid.length;
    }
    getSnapshots() {
        return this.history.times.map((t, i) => ({
            time_hours: t,
            gas_production_rate: this.history.gasRates[i],
            water_production_rate: this.history.waterRates[i],
            hydrate_saturation_avg: this.getAverageSaturation() / 100,
            dissociation_front: this.history.fronts[i],
            cumulative_gas: this.history.cumGas[i],
            cumulative_water: this.history.cumWater[i],
            avg_temperature: this.history.avgTemps[i] ?? this.params.temperature
        }));
    }
    getProfiles() {
        const profiles = {};
        const snapshotInterval = Math.max(1, Math.floor(this.history.times.length / 10));
        for (let t = 0; t < this.history.times.length; t += snapshotInterval) {
            const timeKey = this.history.times[t];
            profiles[timeKey] = this.grid.map(cell => ({
                distance: cell.x,
                S_h: cell.S_h,
                S_g: cell.S_g,
                S_w: cell.S_w,
                P: cell.P_h,
                T: cell.T
            }));
        }
        return profiles;
    }
    getFullSaturationProfiles() {
        return this.snapshotProfiles;
    }
    setLithology(lithology) {
        this.thermalCond.setLithologyProperties(lithology);
        this.params.lithology = lithology;
    }
    getLithologyInfo() {
        return {
            type: this.thermalCond.lithology,
            name: this.thermalCond.name,
            lambda_s: this.thermalCond.lambda_s,
            rho_s: this.thermalCond.rho_s,
            c_s: this.thermalCond.c_s
        };
    }
    getPeakGasRate() {
        return Math.max(...this.history.gasRates);
    }
    getMaxDissociationFront() {
        return Math.max(...this.history.fronts);
    }
}
export const HydratePhysics = HydrateReservoirCoupled;
//# sourceMappingURL=physics.js.map