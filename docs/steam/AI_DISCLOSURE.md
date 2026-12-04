# 《不见刀》（Unseen Blade）Steam AI 生成内容披露清单

> 用途：供开发者填写 Steamworks 后台「Content Survey → AI-Generated Content Disclosure」。
> 本清单仅据仓库现有资产客观盘点，提交表单由开发者本人核对确认。

---

## 一、总览声明（Pre-Generated vs. Live-Generated）

- **预先生成（Pre-Generated）**：**是**。游戏中部分配音、角色立绘、配乐、音效、英文译文及宣传/应用图标在开发阶段使用 AI 工具生成，并经人工筛选、后期处理（像素格还原、音量均衡、无缝循环剪辑、导演词重录听审）后静态打包进游戏安装目录。
- **运行时生成（Live-Generated）**：**否**。游戏运行期间**不调用任何 AI 模型或在线生成接口**，不连接任何第三方生成服务，所有音频、美术与文本均为打包时固化的静态资源。

---

## 二、预先生成资产明细

| 资产类别 | 仓库路径 | 实际数量（12-05 盘点） | 生成工具 / 模型 | 人工加工与用途说明 | 是否运行时生成 |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **角色配音（VO）** | `src/assets/voice/**/*.mp3` | **323 条**（21 个角色目录：刘白 105、杜五 63、孙婆婆 40、冯铁臂 20、崔玄 15、韩越 12、卢昭 11、封寒 8、周默 7、阎虎 6、石雷 5、行商 4、哨兵 4、殷毒 4、厉锋 3、赵云 3、张辽 3、夏侯惇 3、谢渊 3、华佗 2、铁镇 2） | **Breeze TTS 2**（本地运行，驱动脚本位于 `GameProtos/voice/`） | 每位角色固定参考音色、逐句撰写情绪导演词，人工逐条听审并对瑕疵条目重录；仅用于剧情与据点中文语音播放 | 否 |
| **角色对话立绘** | `src/assets/portraits/*.png`（及相关立绘资源） | **47 张** | AI 图像生成（经 `tools/portraits.py` 流水线） | 生成后经像素格还原、色调统一与去杂边处理，用于对话立绘与情绪表情切换 | 否 |
| **背景音乐（BGM）** | `src/assets/audio/bgm_*.mp3` | **10 首**（`bgm_opening`、`bgm_yard`、`bgm_battle`、`bgm_elite`、`bgm_boss`、`bgm_calm`、`bgm_kiln`、`bgm_coldopen`、`bgm_fall`、`bgm_afterkill`） | AI 音乐生成（离线生成后人工裁剪循环点） | 经节拍对齐与尾首交叉淡化制作无缝循环点（`MUSIC_LOOPS`），用于标题、古窑、战斗、首领与过场配乐 | 否 |
| **战斗与环境音效（SFX / Stings）** | `src/assets/audio/*.mp3`（非 `bgm_`） | **169 条**（含战斗刀剑打击、破势、环境、UI、胜负长音等） | **Stable Audio 3**（离线多版本生成，筛选合成） | 按打击层次人工挑选多 take 变体、统一响度并分层混音；雨声环境层为代码纯确定性程序化 PCM（非 AI） | 否 |
| **英文译文** | `src/present/act/en.json` | **4,733 条键值** | LLM / 机器辅助翻译（配合 `docs/ENGLISH_GLOSSARY.md` 术语表） | 用于英文语言切换；目前尚待英文母语者通稿润色（详见 `RELEASE_CHECKLIST.md`） | 否 |
| **商店封面与图标** | `steam/build/icon.ico`、`steam/build/icon.png` 及商店宣传封面图 | 图标 2 个 + 宣传封面 | AI 图像生成 + 人工构图/裁切校色 | 用于应用图标与商店页宣传图（提交商店素材前建议与最终实机画面风格复核一致） | 否 |

---

## 三、明确非 AI 生成的核心内容

以下核心游戏内容由代码或人工创作完成，**不属于** AI 生成内容：
- **3D 体素角色、兵器与场景**：由程序化体素脚本（`src/present/asm/**`、`src/present/act/foes/*_models.ts`、`weapons.ts`）与作者在 MagicaVoxel 中手工精修的 `.vox` 模型（`vox/`）构成。
- **动作动画与战斗逻辑**：全程序化骨骼动画与解析 IK（`ninjaAct.ts`、`foe_motion.ts`、`hideout_people.ts`）、完整战斗/肉鸽逻辑代码。
- **字库文件**：开源字体「长坂点宋 16」（OFL）、「缝合像素体」（OFL）及正文字体子集。
- **中文剧情大纲与核心台词**：作者主导构思定稿、人工多轮删改打磨。

---

## 四、Steamworks 后台填写建议（英文参考草稿，供开发者修改后使用）

> **Pre-Generated AI Content**:
> During development, AI-assisted tools were used to pre-generate static assets that were subsequently curated, edited, and processed by the developer:
> - **Voice-over**: 323 Chinese dialogue voice lines pre-generated locally with Breeze TTS 2, individually reviewed and re-recorded for tone consistency.
> - **Character Portraits & Promotional Art**: 47 dialogue portraits and cover/icon artwork generated with AI image tools and post-processed into pixel-art grids.
> - **Music & Sound Effects**: 10 background music tracks and combat/UI sound effects pre-generated offline (including Stable Audio 3) and edited for seamless looping and mixing.
> - **English Localization Draft**: Initial English text translations assisted by AI tools alongside a hand-maintained glossary.
>
> **Live-Generated AI Content**: None. The game does not generate any audio, visuals, text, or code at runtime and makes no calls to external AI services.
