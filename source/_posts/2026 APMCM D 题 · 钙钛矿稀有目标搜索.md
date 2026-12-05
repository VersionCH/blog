---
title: 2026 APMCM D 题 · 钙钛矿稀有目标搜索
date: 2026-12-05 12:25:19
categories:
  - [数学建模, APMCM]
tags:
  - APMCM
  - 量子计算
  - 机器学习
---

> 题目：Application of Special Purpose Quantum Computer to Rare-Target Search in
> Perovskite Candidate Materials
>
> 本仓库按赛题三问分目录组织：`problem1_surrogate/`（代理模型 V̂）、
> `problem2_qubo/`（双中心化 QUBO 与精确 argmin）、`problem3_encoding/`（族级编码与
> 位宽预算），共享代码在 `common/`，论文与图在 `paper/`，所有运行产物在
> `results/problem1|2|3/`。

---

## 1. 三分钟上手

```bash
# 0. 前置准备（重要）：
# 请将官方提供的原始数据（02、03、04等）放置于当前目录下的 "./数/" 文件夹内。
# （注：官方原始数据不得直接打包，故需评委自行放入）
cd Dapmcm26301832fj
# ① 冒烟：8 个 epoch，约 5 秒，只验证代码能跑通
python3 problem1_surrogate/train_and_evaluate.py --quick --out /tmp/smoke

# ② 全流程：约 5 分钟，覆盖全部结果文件
python3 problem1_surrogate/train_and_evaluate.py --epochs 200 --seeds 2026,7,11
python3 problem1_surrogate/infer_pool_physics.py
python3 problem1_surrogate/ablate_gap_consistency.py
python3 problem1_surrogate/analyze_benchmark.py
python3 problem2_qubo/verify_qubo.py
python3 problem3_encoding/verify_encoding.py
python3 problem2_qubo/annealing_check.py

# ③ 论文（可选）：重新出图 + 生成 docx
python3 paper/make_figures.py
python3 paper/build_docx.py paper/paper_zh.md paper/paper_zh.docx zh
python3 paper/build_docx.py paper/paper_en.md paper/paper_en.docx en
```

脚本内部用 `common/paths.py` 定位项目根与 `results/problemN/`，因此在任何目录下
用绝对路径调用都能正确写盘。

---

## 2. 目录结构

```
2026_APMCM_D_Project/
├── README.md
├── common/                      共享代码
│   ├── paths.py                 项目根、results/problem1|2|3 常量
│   ├── data_loader.py           读表、元素描述符、池化特征、硬断言
│   └── pinn_model.py            MLP 主干、罚函数与解析梯度
├── problem1_surrogate/          第 1 问：代理模型
│   ├── train_and_evaluate.py    训练 / 四组消融 / 导出预测
│   ├── infer_pool_physics.py    候选池物理量与容差余量
│   ├── ablate_gap_consistency.py 能带自洽项开/关
│   └── analyze_benchmark.py     残差分箱、跨方案一致性、回放检验
├── problem2_qubo/               第 2 问：QUBO
│   ├── verify_qubo.py           双中心化、最紧 λ、截断、零集
│   └── annealing_check.py       交换邻域 vs 单比特翻转退火
├── problem3_encoding/           第 3 问：族级编码
│   └── verify_encoding.py       充分 λ 上界、位宽扫描、W 置零对照
├── paper/                       论文
│   ├── paper_zh.md / .docx      中文稿
│   ├── paper_en.md / .docx      英文稿
│   ├── make_figures.py          7 张插图（纯标准库出 PNG）
│   ├── figs/                    fig0–fig6
│   └── notes/                   公式、消融、案例三份草稿
└── results/
    ├── problem1/                指标、预测表、池物理量、基准与回放
    ├── problem2/                qubo_verify.json、sa_q2.json
    └── problem3/                encode_verify.json
```

### 旧路径 → 新路径

| 旧 | 新 |
| --- | --- |
| `data_process/data_loader.py` | `common/data_loader.py` |
| `models/pinn_model.py` | `common/pinn_model.py` |
| `main/train_eval.py` | `problem1_surrogate/train_and_evaluate.py` |
| `infer_pool_phy.py` | `problem1_surrogate/infer_pool_physics.py` |
| `ablate_consistency.py` | `problem1_surrogate/ablate_gap_consistency.py` |
| `analysis_benchmark.py` | `problem1_surrogate/analyze_benchmark.py` |
| `qubo_verify.py` | `problem2_qubo/verify_qubo.py` |
| `sa_check.py` | `problem2_qubo/annealing_check.py` |
| `encode_verify.py` | `problem3_encoding/verify_encoding.py` |
| `paper_assets/` | `paper/`（`论文.md` → `paper_zh.md`） |
| `results/*.json` | `results/problem1 | 2 | 3/*.json` |

---

## 3. 每个脚本产出什么

| 脚本 | 主要产物 |
| --- | --- |
| `train_and_evaluate.py` | `metrics.json`、`ablation_table.md`、`val_predictions.csv`、`test_predictions.csv`、`pool_predictions.csv`、`train.log` |
| `infer_pool_physics.py` | `pool_phy.json`、`pool_phy_consensus.json` |
| `ablate_gap_consistency.py` | `metrics.json` 中的 `gap_ablation` 段 |
| `analyze_benchmark.py` | `benchmark_cross.json`、`replay_check.json` |
| `verify_qubo.py` | `results/problem2/qubo_verify.json` |
| `annealing_check.py` | `results/problem2/sa_q2.json` |
| `verify_encoding.py` | `results/problem3/encode_verify.json` |

`train_and_evaluate.py` 支持 `--epochs`、`--seeds`、`--out`、`--quick`；
`--quick` 只用于冒烟，数值与正式结果不同。

---

## 4. 任务与数据

候选空间是 `52(A) × 52(B) × 7(X) = 18,928` 的满因子格点，工程窗口为

| 条件 | 阈值 | 罚项 |
| --- | --- | --- |
| 形成能 | `e_form < 0.21` | `v_form` |
| 带隙下限 | `gap ≥ 1.4` | `v_gap_low` |
| 带隙上限 | `gap ≤ 3.1` | `v_gap_high` |
| 价带顶 | `vbm > 5.73` | `v_vbm` |
| 导带底 | `cbm < 4.50` | `v_cbm` |

五者同时满足的只有 **19 / 18,928（0.1004%）**，且 19 条全在无标签的 04 中，
02、03 各 0 条。所以本质是**极端不平衡的稀有事件排序**：RMSE 只说明整体拟合，
决定成败的是“预算 K 内能捞到几个 V=0”。评估因此同时报 RMSE/MAE/MAPE 与
Spearman、P@K、预算覆盖率。

官方数据在 `/数` 下平铺，文件名固定（不可改）：

| 文件 | 行数 | 用途 |
| --- | --- | --- |
| `02_castelli_train.csv` | 11,256 | 训练（含 `V` 与四个物理量） |
| `03_castelli_val.csv` | 3,969 | 选模与全部报告指标 |
| `04_castelli_test_holdout.csv` | 3,703 | 仅成分，输出 `V_hat` 提交 |
| `06_castelli_no_physics.csv` | 15,225 | 02∪03 去物理量，模拟推理期输入 |
| `07_castelli_q2_pool.csv` | 2,704 | `X = NO2` 全 (A,B)，第 2 问取值表 |
| `08_castelli_q3_pool.csv` | 8,112 | 三个 X 平面 × (A,B) |
| `11_castelli_q2_pool_blind.csv` | 529 | 07∩04 盲池 |
| `12_castelli_q3_pool_blind.csv` | 1,587 | 08∩04 盲池 |

数据目录探测顺序：`--data-dir` > `APMCM_DATA_DIR` > `./data` > 面板上传目录。

启动时对三条关系硬断言：07 的 id 集合等于 08 的 NO₂ 分块；08 行数为 3×2,704；
11、12 分别是 07、08 与 04 的交集。任一不成立即中止。

---

## 5. 方法与主要结果

```
组分 (A,B,X)
   ├─ 元素描述符 12×2 + X 基团 one-hot(7)+4 + 相互作用 10 + 池化 11+4
   │                                       ↓ 标准化拼接，共 60 维
   └─ MLP(96,64,tanh) ──► [e_form, gap, vbm, cbm]
                           ↓
        V̂ = Σ_k [max(0, d_k/0.5)]²    ← 物理罚函数（结构约束）
        L  = Huber(√(V̂+1e-3), √V) + 0.30·L_head + 0.02·L_cons
                           ↓ 冻结推理
        T_ij = c + u_i + v_j + W_ij   ← 双中心化，逐点无损
                           ↓
        QUBO：104 变量 / 5,356 耦合，λ=40.06/43.63/48.92，b≥10
```

官方 03、3 种子均值：

| 配置 | RMSE | MAE | R² | ρ | MAPE/% | P@20 |
| --- | --- | --- | --- | --- | --- | --- |
| 描述符直接回归 | 5.2449 | 3.4210 | 0.7720 | 0.9013 | 41.04 | 0.133 |
| ＋物理约束 | 4.6546 | 2.6575 | 0.8204 | 0.9291 | 18.60 | 0.633 |
| ＋多尺度池化（负结果） | 4.7737 | 2.8020 | 0.8111 | 0.9209 | 20.11 | 0.583 |
| **三模型集成** | **4.4216** | **2.4212** | **0.8380** | **0.9379** | **18.18** | **0.700** |

- 真实前 1%（40 条）在 2%/5%/10%/20% 预算下覆盖 0.800/0.900/0.950/1.000。
- 通道精度：e_form R² 0.9054、gap 0.7068、cbm 0.9360、vbm 0.9260；能带自洽残差 0.0063 eV。
- 回放集（07∩(02∪03)，2,175 条）ρ=0.9561，真实最优 La–Si–NO₂ 排第 1。
- 问题二：La–Ti–NO₂，V̂*=0.000479，λ=40.0552，耦合 5,356，b≥10。
- 问题三：9 个 V̂=0 格点，4 个稳健核，按余量推荐 K–Nb–O₃（0.367 eV）。

---

## 6. 已知限制

1. 02、03 无正例（19 条全在 04），模型无法在“可行/不可行”上校准，只能用于定序与圈定。
2. `gap = 0` 占 96.24%，是金属性而非缺失；当 NaN 删除会丢掉九成六样本。
3. 03 中 `V < 0.05` 仅 2 条，MAPE 只在 `V > 0.05` 子集（覆盖 99.95%）上报告。
4. 回归向均值收缩：残差首十分位 +1.24、末十分位 −4.02；保序，不影响 argmin，绝对值不可采信。
5. 单种子 argmin 在零集内漂移（三个种子分别为 Ba–Ta、Y–Ti、Sr–Ta），
   故用“先平均四个物理量再合成 V̂”的共识口径＋容差余量。
6. 未接入 SPQC 实机：位宽、λ、耦合数是预算值；命中率来自本地交换邻域退火
   （朴素单比特翻转 0 命中）。
7. 元素描述符（尤其 X 基团有效电荷与半径）是构造性近似，属建模假设。

---

## 7. 环境与耗时

- `python ≥ 3.10`、`numpy ≥ 1.24`；无 torch / pandas / sklearn。
- 单模型单种子 10–20 秒；全流程（4 配置 × 3 种子 + 6 个核对脚本）约 5 分钟。
- `--quick` 用 8 个 epoch，约 5 秒。
- 本机 numpy 在 `/www/server/panel/data/agent/output/staging/pylibs`，须先
  `export PYTHONPATH=...`；`time PYTHONPATH=...` 会报 127，请写
  `env PYTHONPATH=... python3 ...`。
