# 青空文庫から作成したひらがな本文

[青空文庫の収録ファイルの取り扱い](https://www.aozora.gr.jp/guide/kijyunn.html)に従い、[公式公開目録](https://www.aozora.gr.jp/index_pages/list_person_all_extended_utf8.zip)の作品・人物の著作権フラグがともに「なし」で、単独著者かつ新字新仮名の作品を選びました。底本・入力者・校正者・由来の注記・元のXHTMLと本文のSHA-256は [sources.json](sources.json) に収録しています。

[変換処理](../train/prepare.py)で本文を抜き出し、書誌情報・見出し・注記を除きました。原文のルビを優先し、作品別の読み指定とpykakasiでひらがなに変換しています。感嘆符と疑問符を句点に置き換え、空白・かぎ括弧などを除き、連続する句読点をまとめました。機械変換には人名や助数詞などの誤読が残ります。原文を読む場合は各作品の図書カードを参照してください。

作品名を押すと図書カード、文字数を押すと変換後の本文が開きます。

| 用途 | 著者 | 作品 | 文字数 |
|---|---|---|---:|
| 学習 | 宮沢賢治 | [注文の多い料理店](https://www.aozora.gr.jp/cards/000081/card43754.html) | [5,896](train/43754.txt) |
| 学習 | 宮沢賢治 | [どんぐりと山猫](https://www.aozora.gr.jp/cards/000081/card43752.html) | [6,730](train/43752.txt) |
| 学習 | 宮沢賢治 | [狼森と笊森、盗森](https://www.aozora.gr.jp/cards/000081/card43753.html) | [6,241](train/43753.txt) |
| 学習 | 宮沢賢治 | [よだかの星](https://www.aozora.gr.jp/cards/000081/card473.html) | [5,691](train/473.txt) |
| 学習 | 宮沢賢治 | [やまなし](https://www.aozora.gr.jp/cards/000081/card46605.html) | [2,875](train/46605.txt) |
| 学習 | 宮沢賢治 | [いちょうの実](https://www.aozora.gr.jp/cards/000081/card51156.html) | [2,697](train/51156.txt) |
| 学習 | 新美南吉 | [ごん狐](https://www.aozora.gr.jp/cards/000121/card628.html) | [5,344](train/628.txt) |
| 学習 | 新美南吉 | [手袋を買いに](https://www.aozora.gr.jp/cards/000121/card637.html) | [4,047](train/637.txt) |
| 学習 | 新美南吉 | [赤い蝋燭](https://www.aozora.gr.jp/cards/000121/card627.html) | [1,252](train/627.txt) |
| 学習 | 新美南吉 | [王さまと靴屋](https://www.aozora.gr.jp/cards/000121/card4721.html) | [1,086](train/4721.txt) |
| 学習 | 新美南吉 | [木の祭り](https://www.aozora.gr.jp/cards/000121/card4724.html) | [1,432](train/4724.txt) |
| 学習 | 新美南吉 | [去年の木](https://www.aozora.gr.jp/cards/000121/card4719.html) | [835](train/4719.txt) |
| 学習 | 小川未明 | [赤いろうそくと人魚](https://www.aozora.gr.jp/cards/001475/card51005.html) | [7,941](train/51005.txt) |
| 学習 | 小川未明 | [赤い手袋](https://www.aozora.gr.jp/cards/001475/card51011.html) | [1,834](train/51011.txt) |
| 学習 | 小川未明 | [赤い魚と子供](https://www.aozora.gr.jp/cards/001475/card51093.html) | [2,841](train/51093.txt) |
| 学習 | 小川未明 | [青い玉と銀色のふえ](https://www.aozora.gr.jp/cards/001475/card51496.html) | [2,321](train/51496.txt) |
| 学習 | 小川未明 | [赤い船](https://www.aozora.gr.jp/cards/001475/card50975.html) | [4,137](train/50975.txt) |
| 学習 | 小川未明 | [兄と魚](https://www.aozora.gr.jp/cards/001475/card51500.html) | [1,862](train/51500.txt) |
| 学習 | 楠山正雄 | [桃太郎](https://www.aozora.gr.jp/cards/000329/card18376.html) | [5,819](train/18376.txt) |
| 学習 | 楠山正雄 | [浦島太郎](https://www.aozora.gr.jp/cards/000329/card3390.html) | [5,937](train/3390.txt) |
| 学習 | 楠山正雄 | [一寸法師](https://www.aozora.gr.jp/cards/000329/card43457.html) | [6,226](train/43457.txt) |
| 学習 | 楠山正雄 | [一本のわら](https://www.aozora.gr.jp/cards/000329/card43458.html) | [6,122](train/43458.txt) |
| 学習 | 楠山正雄 | [舌切りすずめ](https://www.aozora.gr.jp/cards/000329/card18378.html) | [4,148](train/18378.txt) |
| 学習 | 楠山正雄 | [ねずみの嫁入り](https://www.aozora.gr.jp/cards/000329/card18335.html) | [1,692](train/18335.txt) |
| 学習 | 夢野久作 | [犬のいたずら](https://www.aozora.gr.jp/cards/000096/card46689.html) | [1,402](train/46689.txt) |
| 学習 | 夢野久作 | [犬の王様](https://www.aozora.gr.jp/cards/000096/card46690.html) | [1,606](train/46690.txt) |
| 学習 | 夢野久作 | [きのこ会議](https://www.aozora.gr.jp/cards/000096/card46694.html) | [1,818](train/46694.txt) |
| 学習 | 夢野久作 | [キャラメルと飴玉](https://www.aozora.gr.jp/cards/000096/card46709.html) | [1,078](train/46709.txt) |
| 学習 | 夢野久作 | [働く町](https://www.aozora.gr.jp/cards/000096/card46702.html) | [312](train/46702.txt) |
| 学習 | 夢野久作 | [寝ぼけ](https://www.aozora.gr.jp/cards/000096/card46700.html) | [1,082](train/46700.txt) |
