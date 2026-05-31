export interface GridCell {
  x: number;
  P_h: number;
  S_h: number;
  S_g: number;
  S_w: number;
  T: number;
  k_d: number;
  dissociationRate: number;
  k_r: number;
}

export interface SimulationParams {
  wellPressure: number;
  temperature: number;
  initialSaturation: number;
  reservoirDepth: number;
  reservoirThickness: number;
  porosity: number;
  permeability: number;
  reservoirLength: number;
  gridSize: number;
  lithology?: LithologyType;
  relPermParams?: RelativePermeabilityParams;
  kineticsParams?: KineticsParams;
}

export type LithologyType = 'sandstone' | 'shale' | 'limestone' | 'siltstone' | 'coal';

export interface LithologyProperties {
  lambda_s: number;
  rho_s: number;
  c_s: number;
  name: string;
}

export interface RelativePermeabilityParams {
  S_wc?: number;
  S_gr?: number;
  S_hr?: number;
  n_w?: number;
  n_g?: number;
  n_h?: number;
}

export interface KineticsParams {
  k0?: number;
  Ea?: number;
  maxRate?: number;
}

export interface HistoryData {
  gasRates: number[];
  waterRates: number[];
  cumGas: number[];
  cumWater: number[];
  times: number[];
  fronts: number[];
  avgTemps: number[];
}

export interface SnapshotProfile {
  distance: number;
  S_h: number;
  S_g: number;
  S_w: number;
  P: number;
  T: number;
}

export interface SnapshotData {
  time: number;
  profile: SnapshotProfile[];
}

export interface ProductionSnapshot {
  time_hours: number;
  gas_production_rate: number;
  water_production_rate: number;
  hydrate_saturation_avg: number;
  dissociation_front: number;
  cumulative_gas: number;
  cumulative_water: number;
  avg_temperature: number;
}

export interface LithologyInfo {
  type: LithologyType;
  name: string;
  lambda_s: number;
  rho_s: number;
  c_s: number;
}

export interface MobileProductionData {
  timestamp: number;
  gasRate: number;
  waterRate: number;
  cumulativeGas: number;
  cumulativeWater: number;
  dissociationFront: number;
  avgTemperature: number;
  avgSaturation: number;
  status: 'running' | 'paused' | 'completed' | 'error';
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}
