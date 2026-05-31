const express = require('express');
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const db = new Database(path.join(__dirname, 'hydrate.db'));

db.pragma('journal_mode = WAL');

let sseClients = [];
let latestProductionData = null;

function broadcastToSSE(data) {
  const payload = `data: ${JSON.stringify(data)}\n\n`;
  sseClients.forEach(client => {
    try {
      client.res.write(payload);
    } catch (e) {
      console.log('SSE客户端发送失败');
    }
  });
  latestProductionData = data;
}

function removeSSEClient(clientId) {
  sseClients = sseClients.filter(c => c.id !== clientId);
}

setInterval(() => {
  if (latestProductionData && sseClients.length > 0) {
    broadcastToSSE(latestProductionData);
  }
}, 1000);

db.exec(`
  CREATE TABLE IF NOT EXISTS simulation_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    bottom_hole_pressure REAL NOT NULL,
    formation_temperature REAL NOT NULL,
    initial_hydrate_saturation REAL NOT NULL,
    reservoir_depth REAL NOT NULL,
    reservoir_thickness REAL NOT NULL DEFAULT 50,
    porosity REAL NOT NULL DEFAULT 0.35,
    permeability REAL NOT NULL DEFAULT 100,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS production_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER NOT NULL,
    time_hours REAL NOT NULL,
    gas_production_rate REAL NOT NULL,
    water_production_rate REAL NOT NULL,
    hydrate_saturation_avg REAL NOT NULL,
    dissociation_front REAL NOT NULL,
    cumulative_gas REAL NOT NULL,
    cumulative_water REAL NOT NULL,
    avg_temperature REAL NOT NULL DEFAULT 15,
    FOREIGN KEY (run_id) REFERENCES simulation_runs(id)
  );

  CREATE TABLE IF NOT EXISTS spatial_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER NOT NULL,
    snapshot_id INTEGER NOT NULL,
    distance REAL NOT NULL,
    hydrate_saturation REAL NOT NULL,
    gas_saturation REAL NOT NULL,
    water_saturation REAL NOT NULL,
    pressure REAL NOT NULL,
    temperature REAL NOT NULL,
    FOREIGN KEY (run_id) REFERENCES simulation_runs(id),
    FOREIGN KEY (snapshot_id) REFERENCES production_snapshots(id)
  );

  CREATE TABLE IF NOT EXISTS saturation_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER NOT NULL,
    time_hours REAL NOT NULL,
    saturation_data TEXT NOT NULL,
    FOREIGN KEY (run_id) REFERENCES simulation_runs(id)
  );

  CREATE INDEX IF NOT EXISTS idx_snapshots_run_id ON production_snapshots(run_id);
  CREATE INDEX IF NOT EXISTS idx_profiles_run_id ON spatial_profiles(run_id);
  CREATE INDEX IF NOT EXISTS idx_saturation_run_id ON saturation_snapshots(run_id);
`);

const columns = db.prepare("PRAGMA table_info(production_snapshots)").all();
const hasTempCol = columns.some(c => c.name === 'avg_temperature');
if (!hasTempCol) {
  db.exec('ALTER TABLE production_snapshots ADD COLUMN avg_temperature REAL NOT NULL DEFAULT 15');
}

const runColumns = db.prepare("PRAGMA table_info(simulation_runs)").all();
const hasThickness = runColumns.some(c => c.name === 'reservoir_thickness');
if (!hasThickness) {
  db.exec('ALTER TABLE simulation_runs ADD COLUMN reservoir_thickness REAL NOT NULL DEFAULT 50');
  db.exec('ALTER TABLE simulation_runs ADD COLUMN porosity REAL NOT NULL DEFAULT 0.35');
  db.exec('ALTER TABLE simulation_runs ADD COLUMN permeability REAL NOT NULL DEFAULT 100');
}

app.post('/api/runs', (req, res) => {
  const { 
    name, bottom_hole_pressure, formation_temperature, 
    initial_hydrate_saturation, reservoir_depth,
    reservoir_thickness, porosity, permeability
  } = req.body;
  
  const stmt = db.prepare(`
    INSERT INTO simulation_runs 
    (name, bottom_hole_pressure, formation_temperature, initial_hydrate_saturation, 
     reservoir_depth, reservoir_thickness, porosity, permeability)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    name, bottom_hole_pressure, formation_temperature, initial_hydrate_saturation,
    reservoir_depth, reservoir_thickness || 50, porosity || 0.35, permeability || 100
  );
  res.json({ id: result.lastInsertRowid });
});

app.get('/api/runs', (req, res) => {
  const runs = db.prepare('SELECT * FROM simulation_runs ORDER BY created_at DESC').all();
  res.json(runs);
});

app.get('/api/runs/:id', (req, res) => {
  const run = db.prepare('SELECT * FROM simulation_runs WHERE id = ?').get(req.params.id);
  if (!run) return res.status(404).json({ error: 'Not found' });
  res.json(run);
});

app.get('/api/runs/:id/snapshots', (req, res) => {
  const snapshots = db.prepare('SELECT * FROM production_snapshots WHERE run_id = ? ORDER BY time_hours').all(req.params.id);
  res.json(snapshots);
});

app.get('/api/runs/:id/profiles', (req, res) => {
  const profiles = db.prepare('SELECT * FROM spatial_profiles WHERE run_id = ? ORDER BY snapshot_id, distance').all(req.params.id);
  res.json(profiles);
});

app.get('/api/runs/:id/saturation', (req, res) => {
  const saturation = db.prepare('SELECT time_hours, saturation_data FROM saturation_snapshots WHERE run_id = ? ORDER BY time_hours').all(req.params.id);
  const result = saturation.map(s => ({
    time_hours: s.time_hours,
    profile: JSON.parse(s.saturation_data)
  }));
  res.json(result);
});

app.get('/api/runs/:id/dissociation-front', (req, res) => {
  const data = db.prepare(`
    SELECT time_hours, dissociation_front, hydrate_saturation_avg, avg_temperature
    FROM production_snapshots 
    WHERE run_id = ? 
    ORDER BY time_hours
  `).all(req.params.id);
  res.json(data);
});

app.post('/api/snapshots', (req, res) => {
  const { run_id, snapshots, profiles, saturation_profiles } = req.body;

  const delSnap = db.prepare('DELETE FROM production_snapshots WHERE run_id = ?');
  const delProf = db.prepare('DELETE FROM spatial_profiles WHERE run_id = ?');
  const delSat = db.prepare('DELETE FROM saturation_snapshots WHERE run_id = ?');
  
  const insertSnapshot = db.prepare(`
    INSERT INTO production_snapshots 
    (run_id, time_hours, gas_production_rate, water_production_rate, 
     hydrate_saturation_avg, dissociation_front, cumulative_gas, cumulative_water, avg_temperature)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  
  const insertProfile = db.prepare(`
    INSERT INTO spatial_profiles 
    (run_id, snapshot_id, distance, hydrate_saturation, gas_saturation, water_saturation, pressure, temperature)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  
  const insertSaturation = db.prepare(`
    INSERT INTO saturation_snapshots (run_id, time_hours, saturation_data)
    VALUES (?, ?, ?)
  `);

  const transaction = db.transaction(() => {
    delSnap.run(run_id);
    delProf.run(run_id);
    delSat.run(run_id);

    snapshots.forEach((snap) => {
      const snapResult = insertSnapshot.run(
        run_id, snap.time_hours, snap.gas_production_rate, snap.water_production_rate,
        snap.hydrate_saturation_avg, snap.dissociation_front, snap.cumulative_gas, 
        snap.cumulative_water, snap.avg_temperature || 15
      );

      if (profiles && profiles[snap.time_hours]) {
        profiles[snap.time_hours].forEach((p) => {
          insertProfile.run(
            run_id, snapResult.lastInsertRowid, p.distance,
            p.hydrate_saturation, p.gas_saturation, p.water_saturation, p.pressure, p.temperature
          );
        });
      }
    });

    if (saturation_profiles && Array.isArray(saturation_profiles)) {
      saturation_profiles.forEach((sp) => {
        insertSaturation.run(run_id, sp.time, JSON.stringify(sp.profile));
      });
    }
  });

  try {
    transaction();
    res.json({ success: true, message: '快照保存成功' });
  } catch (error) {
    console.error('保存快照失败:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/runs/:id/export', (req, res) => {
  const run = db.prepare('SELECT * FROM simulation_runs WHERE id = ?').get(req.params.id);
  if (!run) return res.status(404).json({ error: 'Not found' });
  
  const snapshots = db.prepare('SELECT * FROM production_snapshots WHERE run_id = ? ORDER BY time_hours').all(req.params.id);
  const profiles = db.prepare('SELECT * FROM spatial_profiles WHERE run_id = ? ORDER BY snapshot_id, distance').all(req.params.id);
  const saturation = db.prepare('SELECT time_hours, saturation_data FROM saturation_snapshots WHERE run_id = ? ORDER BY time_hours').all(req.params.id);
  
  res.json({
    run: run,
    snapshots: snapshots,
    profiles: profiles,
    saturation_profiles: saturation.map(s => ({
      time_hours: s.time_hours,
      profile: JSON.parse(s.saturation_data)
    }))
  });
});

app.delete('/api/runs/:id', (req, res) => {
  const delSat = db.prepare('DELETE FROM saturation_snapshots WHERE run_id = ?');
  const delProf = db.prepare('DELETE FROM spatial_profiles WHERE run_id = ?');
  const delSnap = db.prepare('DELETE FROM production_snapshots WHERE run_id = ?');
  const delRun = db.prepare('DELETE FROM simulation_runs WHERE id = ?');
  
  const transaction = db.transaction(() => {
    delSat.run(req.params.id);
    delProf.run(req.params.id);
    delSnap.run(req.params.id);
    delRun.run(req.params.id);
  });
  
  transaction();
  res.json({ success: true });
});

app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');

  const clientId = Date.now();
  const newClient = {
    id: clientId,
    res: res
  };
  sseClients.push(newClient);
  console.log(`SSE客户端连接: ${clientId}, 总连接数: ${sseClients.length}`);

  if (latestProductionData) {
    res.write(`data: ${JSON.stringify(latestProductionData)}\n\n`);
  }

  res.write(`data: ${JSON.stringify({ type: 'connected', clientId })}\n\n`);

  req.on('close', () => {
    removeSSEClient(clientId);
    console.log(`SSE客户端断开: ${clientId}, 剩余连接数: ${sseClients.length}`);
  });
});

app.post('/api/broadcast', (req, res) => {
  const data = req.body;
  broadcastToSSE(data);
  res.json({ success: true, clients: sseClients.length });
});

app.get('/api/mobile/runs', (req, res) => {
  const runs = db.prepare(`
    SELECT id, name, bottom_hole_pressure, formation_temperature, 
           initial_hydrate_saturation, created_at 
    FROM simulation_runs 
    ORDER BY created_at DESC 
    LIMIT 20
  `).all();
  
  res.json({
    success: true,
    data: runs.map(r => ({
      ...r,
      created_at_formatted: new Date(r.created_at).toLocaleString('zh-CN')
    }))
  });
});

app.get('/api/mobile/latest', (req, res) => {
  const latestRun = db.prepare(`
    SELECT * FROM simulation_runs 
    ORDER BY created_at DESC 
    LIMIT 1
  `).get();

  if (!latestRun) {
    return res.json({
      success: false,
      error: '没有运行记录'
    });
  }

  const latestSnapshot = db.prepare(`
    SELECT * FROM production_snapshots 
    WHERE run_id = ? 
    ORDER BY time_hours DESC 
    LIMIT 1
  `).get(latestRun.id);

  res.json({
    success: true,
    data: {
      run: {
        id: latestRun.id,
        name: latestRun.name,
        bottom_hole_pressure: latestRun.bottom_hole_pressure,
        formation_temperature: latestRun.formation_temperature,
        initial_hydrate_saturation: latestRun.initial_hydrate_saturation
      },
      snapshot: latestSnapshot || null
    }
  });
});

app.get('/api/mobile/run/:id/summary', (req, res) => {
  const run = db.prepare('SELECT * FROM simulation_runs WHERE id = ?').get(req.params.id);
  if (!run) return res.status(404).json({ success: false, error: 'Not found' });

  const snapshots = db.prepare(`
    SELECT time_hours, gas_production_rate, cumulative_gas, dissociation_front, avg_temperature
    FROM production_snapshots 
    WHERE run_id = ? 
    ORDER BY time_hours
  `).all(req.params.id);

  const peakGasRate = Math.max(...snapshots.map(s => s.gas_production_rate));
  const maxFront = Math.max(...snapshots.map(s => s.dissociation_front));
  const totalGas = snapshots.length > 0 ? snapshots[snapshots.length - 1].cumulative_gas : 0;
  const finalTemp = snapshots.length > 0 ? snapshots[snapshots.length - 1].avg_temperature : run.formation_temperature;

  res.json({
    success: true,
    data: {
      run: {
        id: run.id,
        name: run.name,
        params: {
          bottom_hole_pressure: run.bottom_hole_pressure,
          formation_temperature: run.formation_temperature,
          initial_hydrate_saturation: run.initial_hydrate_saturation,
          permeability: run.permeability,
          porosity: run.porosity
        }
      },
      summary: {
        total_time_hours: snapshots.length > 0 ? snapshots[snapshots.length - 1].time_hours : 0,
        peak_gas_rate: peakGasRate,
        max_dissociation_front: maxFront,
        total_gas_production: totalGas,
        temperature_drop: run.formation_temperature - finalTemp
      },
      snapshots: snapshots
    }
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    data: {
      status: 'running',
      timestamp: Date.now(),
      sse_clients: sseClients.length,
      version: '2.0.0'
    }
  });
});

app.listen(PORT, () => {
  console.log(`Hydrate Reservoir Simulation Server v2.0.0 running at http://localhost:${PORT}`);
  console.log(`SSE实时流: http://localhost:${PORT}/api/stream`);
  console.log(`移动端API: http://localhost:${PORT}/api/mobile/*`);
});
