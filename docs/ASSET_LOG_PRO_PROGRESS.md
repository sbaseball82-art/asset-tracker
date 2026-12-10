# ASSET LOG PRO 進捗管理
最終確認: 2026-12-10 (JST)
Issue #27（ルックスルー）、#36（日次公開）。AGENTS.md、CLAUDE.md、ASSET_LOG_PRO_SPEC.md が優先。

| 項目 | 証跡・現状 | 完了条件 |
|---|---|---|
| レビュー済み入力経路 | PR #51 merged: 55db0b77c5be3a47666397a5a46e7bb873a799c8 | 統合済み。再マージ不要 |
| 入力JSONの曖昧性排除 | 回帰テスト f3ae0f538d18d42595a03ef1d135387ea4735456、実装 e18aee1822a07a6f9cd4a3dd62a70c4f4794cb4d | PR #52 merged: 16e0fc855b5093dd1c9506fc260e93bf32f30af5。CI・独立レビューの証跡は別途確認 |
| 公式構成比 | VTI/VYM/VOO/HDV/QQQ/SCHD/FANGPLUS の取得・保存・派生公開の許諾未確認 | 根拠をレビューし、実際の公表基準日が価格日以前35日以内の検証済み入力のみ追加 |
| 取得率 | gh-pages 公開JSON 2026-12-10 19:05 JST: 6.389769%、対象内6.426033%、unavailable。マニフェスト0件 | 必須商品を解決し、既存90%停止/95%警告基準を維持 |
| TOP30・セクター・重複 | 実データでの本番検証未完了 | 数値検算、欠損時の非表示、公開画面検証 |
| 日次更新 | 定時実行の証跡未確認 | schedule実行、公開JSONの独立再計算、公開ファイル限定更新を確認 |
| 本番 | https://sbaseball82-art.github.io/asset-tracker/asset-log-pro/ | HTTP取得、ブラウザ操作、実機iPhoneを区別して検証 |

許諾待ちと独立したコード検証を分離。許諾不明データの取得・保存・公開、架空の本番データ、閾値緩和、追加費用は禁止。
各PRの正確なhead SHA、CI結果、レビュー、残課題はPRの記録を参照し、確認後に本表を更新する。CI成功を実機確認と扱わない。

## 公開情報のみの取得方針（Issue #53、2026-12-10）
所有者指示: 外部へのメール・問い合わせ・個別許諾申請は行わない。公開規約で無料利用・保存・派生公開が確認できる情報のみ採用する。

| 候補 | 公開根拠 | 判定 |
|---|---|---|
| SEC EDGAR | https://www.sec.gov/about/webmaster-frequently-asked-questions | 公開提出資料は再利用可。ただし基準日の遅延が障害 |
| TickerInside | https://tickerinside.com/legal/ | 独自成果はCC BY 4.0、運用会社の権利は対象外。上流条件を確認する |
| ETFIQ | https://etfiq.com/data/ | 独自集計は出典表示で利用可、運用会社データは元の利用条件に従う |
| Portfolio Terminal | https://portfolio-terminal.com/etf-overlap | 新しい構成比の表示は確認。無償再配布の根拠は未確認 |

2026-12-10を比較日とする候補の公開メタデータ（構成比そのものは投入しない）:
- VTI/VOO: https://tickerinside.com/etf/vti/ / https://tickerinside.com/etf/voo/ — SEC 2026-09-30、71日経過。
- VYM: https://tickerinside.com/etf/vym/ — 確認できたページはSEC 2026-07-31、132日経過。ページ自体の鮮度も限定的。
- QQQ: https://tickerinside.com/etf/qqq/ — SEC 2026-09-30、71日経過。
- SCHD: https://tickerinside.com/etf/schd/ — SEC 2026-08-31、101日経過。
- HDV: https://tickerinside.com/etf/hdv/ — 運用会社ファイル2026-12-07、3日経過。ただし上流の再利用条件未確認。
- FANGPLUS: 現時点で35日以内の全構成比かつ再利用可能な経路を確認できず。

今回、両条件を満たす新規入力は0件。日付・ソースを偽装せず、35日・90%/95%・公開データのみの条件を維持する。候補の利用可能性が確認できるまで許可ドメインを拡大しない。公開サイトの実ブラウザ動作は未確認。
