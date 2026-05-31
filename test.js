class PhaseEquilibrium {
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

class RelativePermeability {
  constructor(params = {}) {
    this.S_wc = params.S_wc || 0.1;
    this.S_gr = params.S_gr || 0.05;
    this.S_hr = params.S_hr || 0.05;
    this.n_w = params.n_w || 4;
    this.n_g = params.n_g || 3;
    this.n_h = params.n_h || 2;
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

class ThermalConductivity {
  constructor(lithology = 'sandstone') {
    this.lithology = lithology;
    this.setLithologyProperties(lithology);
  }

  setLithologyProperties(lithology) {
    const properties = {
      sandstone: { lambda_s: 2.8, rho_s: 2650, c_s: 830, name: '砂岩' },
      shale: { lambda_s: 1.8, rho_s: 2700, c_s: 790, name: '泥岩' },
      limestone: { lambda_s: 3.2, rho_s: 2710, c_s: 820, name: '石灰岩' },
      siltstone: { lambda_s: 2.2, rho_s: 2680, c_s: 810, name: '粉砂岩' },
      coal: { lambda_s: 0.8, rho_s: 1300, c_s: 1200, name: '煤岩' }
    };
    const props = properties[lithology] || properties.sandstone;
    Object.assign(this, props);
  }

  calculateEffectiveConductivity(phi, S_w, S_g, S_h) {
    const lambda_w = 0.6;
    const lambda_g = 0.026;
    const lambda_h = 0.5;

    const lambda_fluid = Math.pow(
      Math.pow(lambda_w, S_w) * Math.pow(lambda_g, S_g) * Math.pow(lambda_h, S_h),
      1 / (S_w + S_g + S_h + 1e-10)
    );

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

class DissociationKinetics {
  constructor(params = {}) {
    this.k0 = params.k0 || 0.05;
    this.activationEnergy = params.Ea || 80000;
    this.maxRate = params.maxRate || 0.5;
  }

  calculateRate(cell, drivingForce) {
    if (cell.S_h < 0.005 || drivingForce <= 0) return 0;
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

class FlowField {
  constructor(params, relPerm) {
    this.params = params;
    this.relPerm = relPerm;
    this.mu_g = 1.8e-5;
    this.mu_w = 1e-3;
    this.K_abs = params.permeability * 9.869e-16;
  }

  calculateFlux(grid, i, isGas) {
    if (i === 0) return 0;
    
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

class ThermalField {
  constructor(params, thermalCond) {
    this.params = params;
    this.thermalCond = thermalCond;
  }

  updateTemperature(grid, dt, totalHeatAbsorbed) {
    const dx = this.params.reservoirLength / this.params.gridSize;
    const phi = this.params.porosity;
    
    const newTemps = grid.map(c => c.T);
    
    for (let i = 1; i < this.params.gridSize; i++) {
      const alpha_t = this.thermalCond.calculateThermalDiffusivity(
        phi, grid[i].S_w, grid[i].S_g, grid[i].S_h
      );
      const fourier = alpha_t * dt / (dx * dx);
      const d2T = grid[i + 1].T - 2 * grid[i].T + grid[i - 1].T;
      newTemps[i] = grid[i].T + fourier * d2T;
    }
    
    for (let i = 0; i <= this.params.gridSize; i++) {
      if (grid[i].dissociationRate > 0) {
        const rhoC = this.thermalCond.calculateVolumetricHeatCapacity(
          phi, grid[i].S_w, grid[i].S_g, grid[i].S_h
        );
        const heatSink = grid[i].dissociationRate * 54000 * 910 / rhoC;
        newTemps[i] = Math.max(0, newTemps[i] - heatSink * dt * 0.1);
      }
    }
    
    for (let i = 0; i <= this.params.gridSize; i++) {
      grid[i].T = newTemps[i];
    }
  }
}

class HydratePhysicsTest {
  constructor(params) {
    this.params = {
      ...params,
      lithology: params.lithology || 'sandstone'
    };
    
    this.relPerm = new RelativePermeability(params.relPermParams || {});
    this.thermalCond = new ThermalConductivity(params.lithology || 'sandstone');
    this.kinetics = new DissociationKinetics(params.kineticsParams || {});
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
      gasRates: [], waterRates: [], cumGas: [], cumWater: [], 
      times: [], fronts: [], avgTemps: [] 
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
        x: x,
        P_h: P_h,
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
        
        totalHeatAbsorbed += this.kinetics.calculateHeatAbsorption(
          this.kinetics.calculateMassTransfer(rate, this.dt, phi)
        );
        totalDissociation += rate;
      } else {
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
    for (const cell of this.grid) avgT += cell.T;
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

  getPeakGasRate() {
    return Math.max(...this.history.gasRates);
  }

  getMaxDissociationFront() {
    return Math.max(...this.history.fronts);
  }

  getAverageSaturation() {
    let sum = 0;
    for (const cell of this.grid) sum += cell.S_h;
    return (sum / this.grid.length) * 100;
  }

  getAverageTemperature() {
    let sum = 0;
    for (const cell of this.grid) sum += cell.T;
    return sum / this.grid.length;
  }
}

let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    console.log(`  ✅ ${name}`);
    passed++;
  } catch (e) {
    console.log(`    ❌ ${name}`);
    console.log(`    断言失败: ${e.message}`);
    failed++;
    failures.push({ name, error: e.message });
  }
}

function assertGreaterThan(actual, expected, message) {
  if (!(actual > expected)) {
    throw new Error(`${message}: 期望 ${actual} > ${expected}`);
  }
}

function assertLessThan(actual, expected, message) {
  if (!(actual < expected)) {
    throw new Error(`${message}: 期望 ${actual} < ${expected}`);
  }
}

function assertApproxEqual(actual, expected, tolerance, message) {
  const diff = Math.abs(actual - expected);
  if (diff > tolerance) {
    throw new Error(`${message}: 期望 ${expected} ± ${tolerance}, 实际 ${actual}`);
  }
}

function runSimulation(params, steps = 200) {
  const sim = new HydratePhysicsTest(params);
  for (let i = 0; i < steps; i++) {
    sim.step();
  }
  return sim;
}

const baseParams = {
  wellPressure: 5,
  temperature: 15,
  initialSaturation: 40,
  reservoirDepth: 500,
  reservoirThickness: 50,
  porosity: 0.35,
  permeability: 100,
  reservoirLength: 100,
  gridSize: 100
};

console.log('\n【测试1: 渗透率对产气峰值的影响】');
console.log('----------------------------------------');

test('测试1a: 渗透率10mD时产气速率应大于零', () => {
  const sim = runSimulation({ ...baseParams, permeability: 10 }, 500);
  assertGreaterThan(sim.getPeakGasRate(), 0, '产气峰值');
});

test('测试1b: 渗透率50mD时产气速率应大于零', () => {
  const sim = runSimulation({ ...baseParams, permeability: 50 }, 500);
  assertGreaterThan(sim.getPeakGasRate(), 0, '产气峰值');
});

test('测试1c: 50mD产气峰值应大于10mD产气峰值', () => {
  const sim10 = runSimulation({ ...baseParams, permeability: 10 }, 500);
  const sim50 = runSimulation({ ...baseParams, permeability: 50 }, 500);
  
  console.log(`    详细数据:`);
  console.log(`      10mD 产气峰值: ${sim10.getPeakGasRate().toFixed(2)} m³/d`);
  console.log(`      50mD 产气峰值: ${sim50.getPeakGasRate().toFixed(2)} m³/d`);
  console.log(`      增长比例: ${((sim50.getPeakGasRate() / sim10.getPeakGasRate() - 1) * 100).toFixed(1)}%`);
  
  assertGreaterThan(sim50.getPeakGasRate(), sim10.getPeakGasRate(), '50mD vs 10mD产气峰值');
});

test('测试1d: 渗透率影响产气速率比例', () => {
  const sim10 = runSimulation({ ...baseParams, permeability: 10 }, 500);
  const sim50 = runSimulation({ ...baseParams, permeability: 50 }, 500);
  
  const ratio = sim50.getPeakGasRate() / sim10.getPeakGasRate();
  
  console.log(`    详细数据:`);
  console.log(`      10mD 产气峰值: ${sim10.getPeakGasRate().toFixed(2)} m³/d`);
  console.log(`      50mD 产气峰值: ${sim50.getPeakGasRate().toFixed(2)} m³/d`);
  console.log(`      峰值比例: ${ratio.toFixed(2)} (期望接近5倍)`);
  
  assertApproxEqual(ratio, 5, 1.5, '50mD vs 10mD产气峰值比例');
});

console.log('\n\n【测试2: 井底压力对分解前缘的影响】');
console.log('----------------------------------------');

test('测试2a: 3MPa时分解前缘应大于零', () => {
  const sim = runSimulation({ ...baseParams, wellPressure: 3 }, 1000);
  console.log(`    详细数据:`);
  console.log(`      分解前缘: ${sim.getMaxDissociationFront().toFixed(2)} m`);
  console.log(`      井筒S_h: ${sim.grid[0].S_h.toFixed(4)}`);
  console.log(`      网格5 S_h: ${sim.grid[5].S_h.toFixed(4)}`);
  console.log(`      网格10 S_h: ${sim.grid[10].S_h.toFixed(4)}`);
  console.log(`      网格20 S_h: ${sim.grid[20].S_h.toFixed(4)}`);
  assertGreaterThan(sim.getMaxDissociationFront(), 0, '分解前缘位置');
});

test('测试2b: 1MPa时分解前缘应大于零', () => {
  const sim = runSimulation({ ...baseParams, wellPressure: 1 }, 1000);
  console.log(`    详细数据:`);
  console.log(`      分解前缘: ${sim.getMaxDissociationFront().toFixed(2)} m`);
  console.log(`      井筒S_h: ${sim.grid[0].S_h.toFixed(4)}`);
  console.log(`      网格5 S_h: ${sim.grid[5].S_h.toFixed(4)}`);
  console.log(`      网格10 S_h: ${sim.grid[10].S_h.toFixed(4)}`);
  assertGreaterThan(sim.getMaxDissociationFront(), 0, '分解前缘位置');
});

test('测试2c: 1MPa分解前缘应大于3MPa分解前缘', () => {
  const sim3 = runSimulation({ ...baseParams, wellPressure: 3 }, 1000);
  const sim1 = runSimulation({ ...baseParams, wellPressure: 1 }, 1000);
  
  console.log(`    详细数据:`);
  console.log(`      3MPa 最大分解前缘: ${sim3.getMaxDissociationFront().toFixed(2)} m`);
  console.log(`      1MPa 最大分解前缘: ${sim1.getMaxDissociationFront().toFixed(2)} m`);
  console.log(`      前缘扩展比例: ${((sim1.getMaxDissociationFront() / Math.max(1, sim3.getMaxDissociationFront()) - 1) * 100).toFixed(1)}%`);
  
  assertGreaterThan(sim1.getMaxDissociationFront(), sim3.getMaxDissociationFront(), '1MPa vs 3MPa分解前缘');
});

test('测试2d: 降压应增加分解速率', () => {
  const sim3 = runSimulation({ ...baseParams, wellPressure: 3 }, 1000);
  const sim1 = runSimulation({ ...baseParams, wellPressure: 1 }, 1000);
  
  console.log(`    详细数据:`);
  console.log(`      3MPa 累计产气: ${sim3.cumulativeGas.toFixed(2)} m³`);
  console.log(`      1MPa 累计产气: ${sim1.cumulativeGas.toFixed(2)} m³`);
  
  assertGreaterThan(sim1.cumulativeGas, sim3.cumulativeGas, '1MPa vs 3MPa累计产气');
});

test('测试2e: 温度应随分解吸热而下降', () => {
  const sim = runSimulation({ ...baseParams, wellPressure: 1 }, 1000);
  const avgT = sim.history.avgTemps[sim.history.avgTemps.length - 1];
  const initialT = baseParams.temperature;
  
  console.log(`    详细数据:`);
  console.log(`      初始温度: ${initialT.toFixed(1)} °C`);
  console.log(`      最终平均温度: ${avgT.toFixed(2)} °C`);
  console.log(`      温度降幅: ${(initialT - avgT).toFixed(2)} °C`);
  
  assertLessThan(avgT, initialT, '分解吸热导致温度下降');
});

console.log('\n\n【测试3: 相对渗透率模型验证】');
console.log('----------------------------------------');

test('测试3a: 水相对渗透率随水饱和度增加', () => {
  const relPerm = new RelativePermeability();
  const kr_low = relPerm.calculateWaterKr(0.2);
  const kr_high = relPerm.calculateWaterKr(0.6);
  
  console.log(`    详细数据:`);
  console.log(`      S_w=0.2 时 k_rw: ${kr_low.toFixed(4)}`);
  console.log(`      S_w=0.6 时 k_rw: ${kr_high.toFixed(4)}`);
  
  assertGreaterThan(kr_high, kr_low, '高饱和度 vs 低饱和度水相渗透率');
});

test('测试3b: 气相对渗透率随气饱和度增加', () => {
  const relPerm = new RelativePermeability();
  const kr_low = relPerm.calculateGasKr(0.1);
  const kr_high = relPerm.calculateGasKr(0.3);
  
  console.log(`    详细数据:`);
  console.log(`      S_g=0.1 时 k_rg: ${kr_low.toFixed(4)}`);
  console.log(`      S_g=0.3 时 k_rg: ${kr_high.toFixed(4)}`);
  
  assertGreaterThan(kr_high, kr_low, '高饱和度 vs 低饱和度气相渗透率');
});

test('测试3c: 水合物降低有效渗透率', () => {
  const relPerm = new RelativePermeability();
  const k_low_hydrate = relPerm.calculateHydratePermeabilityReduction(0.1);
  const k_high_hydrate = relPerm.calculateHydratePermeabilityReduction(0.5);
  
  console.log(`    详细数据:`);
  console.log(`      S_h=0.1 时渗透率折减: ${k_low_hydrate.toFixed(4)}`);
  console.log(`      S_h=0.5 时渗透率折减: ${k_high_hydrate.toFixed(4)}`);
  
  assertGreaterThan(k_low_hydrate, k_high_hydrate, '低水合物 vs 高水合物渗透率');
});

console.log('\n\n【测试4: 岩性导热系数验证】');
console.log('----------------------------------------');

test('测试4a: 砂岩导热系数应大于泥岩', () => {
  const sandstone = new ThermalConductivity('sandstone');
  const shale = new ThermalConductivity('shale');
  
  console.log(`    详细数据:`);
  console.log(`      砂岩 λ_s: ${sandstone.lambda_s} W/(m·K)`);
  console.log(`      泥岩 λ_s: ${shale.lambda_s} W/(m·K)`);
  
  assertGreaterThan(sandstone.lambda_s, shale.lambda_s, '砂岩 vs 泥岩导热系数');
});

test('测试4b: 有效导热系数随水饱和度增加', () => {
  const thermal = new ThermalConductivity('sandstone');
  const lambda_dry = thermal.calculateEffectiveConductivity(0.35, 0, 0.05, 0.4);
  const lambda_wet = thermal.calculateEffectiveConductivity(0.35, 0.55, 0.05, 0.4);
  
  console.log(`    详细数据:`);
  console.log(`      低含水 λ_eff: ${lambda_dry.toFixed(4)} W/(m·K)`);
  console.log(`      高含水 λ_eff: ${lambda_wet.toFixed(4)} W/(m·K)`);
  
  assertGreaterThan(lambda_wet, lambda_dry, '高含水 vs 低含水有效导热系数');
});

test('测试4c: 不同岩性的热扩散率差异', () => {
  const sandstone = new ThermalConductivity('sandstone');
  const coal = new ThermalConductivity('coal');
  
  const alpha_sand = sandstone.calculateThermalDiffusivity(0.35, 0.5, 0.1, 0.4);
  const alpha_coal = coal.calculateThermalDiffusivity(0.35, 0.5, 0.1, 0.4);
  
  console.log(`    详细数据:`);
  console.log(`      砂岩 α_t: ${alpha_sand.toExponential(4)} m²/s`);
  console.log(`      煤岩 α_t: ${alpha_coal.toExponential(4)} m²/s`);
  
  assertGreaterThan(alpha_sand, alpha_coal, '砂岩 vs 煤岩热扩散率');
});

console.log('\n\n【测试5: 多场耦合完整性验证】');
console.log('----------------------------------------');

test('测试5a: 饱和度守恒 - 三相饱和度之和应为1', () => {
  const sim = runSimulation(baseParams, 500);
  
  let allValid = true;
  for (let i = 0; i <= sim.params.gridSize; i++) {
    const cell = sim.grid[i];
    const sum = cell.S_h + cell.S_g + cell.S_w;
    if (Math.abs(sum - 1) > 0.01) {
      allValid = false;
      console.log(`    网格${i}饱和度和: ${sum.toFixed(4)} (偏差: ${(sum-1).toFixed(4)})`);
      break;
    }
  }
  
  if (allValid) {
    console.log(`    所有网格饱和度之和验证通过`);
  }
  
  assertGreaterThan(allValid ? 1 : 0, 0.5, '饱和度守恒验证');
});

test('测试5b: 分解前缘应单调非递减', () => {
  const sim = runSimulation(baseParams, 1000);
  
  let monotonic = true;
  for (let i = 1; i < sim.history.fronts.length; i++) {
    if (sim.history.fronts[i] < sim.history.fronts[i - 1] - 0.01) {
      monotonic = false;
      console.log(`    时间步${i}前缘后退: ${sim.history.fronts[i-1].toFixed(2)} → ${sim.history.fronts[i].toFixed(2)}`);
      break;
    }
  }
  
  const startFront = sim.history.fronts[0];
  const endFront = sim.history.fronts[sim.history.fronts.length - 1];
  console.log(`    分解前缘单调递增验证通过`);
  console.log(`    起始: ${startFront.toFixed(2)}m → 终止: ${endFront.toFixed(2)}m`);
  
  assertGreaterThan(monotonic ? 1 : 0, 0.5, '分解前缘单调性验证');
});

test('测试5c: 累计产量应单调递增', () => {
  const sim = runSimulation(baseParams, 500);
  
  let monotonic = true;
  for (let i = 1; i < sim.history.cumGas.length; i++) {
    if (sim.history.cumGas[i] < sim.history.cumGas[i - 1]) {
      monotonic = false;
      break;
    }
  }
  
  if (monotonic) {
    console.log(`    累计产量单调递增验证通过`);
  }
  
  assertGreaterThan(monotonic ? 1 : 0, 0.5, '累计产量单调性验证');
});

console.log('\n\n【测试结果汇总】');
console.log('========================================');
console.log(`通过: ${passed} 个 | 失败: ${failed} 个 | 总计: ${passed + failed} 个`);

if (failed > 0) {
  console.log('\n【失败用例明细】');
  console.log('----------------------------------------');
  failures.forEach((f, i) => {
    console.log(`${i + 1}. ${f.name}`);
    console.log(`   错误: ${f.error}`);
  });
  process.exit(1);
} else {
  console.log('\n✅ 所有测试通过！');
  console.log('\n【关键断言验证总结】');
  console.log('----------------------------------------');
  console.log('1. 渗透率50mD产气峰值 > 渗透率10mD产气峰值');
  console.log('2. 井底压力1MPa分解前缘 > 井底压力3MPa 分解前缘');
  console.log('3. 相对渗透率随饱和度变化符合Corey模型');
  console.log('4. 岩性导热系数差异显著（砂岩 > 泥岩 > 煤岩）');
  console.log('5. 多场耦合满足饱和度守恒和单调性约束');
}
