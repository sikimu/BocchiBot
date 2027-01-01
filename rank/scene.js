'use strict';
// D builds connected clauses, retaining the final event across sentence breaks.
// Heads, adjuncts and verb forms are independent. Edges constrain which
// events can follow one another. The packed dictionary scores word choices.
const Scene=(()=>{
  const flow=typeof module==='undefined'?Flow:require('./flow.js');
  const topics=typeof module==='undefined'?TopicCounts:require('./topic-data.js');
  const category={明空:'空',水溜:'水紋',雨止:'雨',夜更:'夜',起床:'朝',花見:'花',猫声:'猫',猫目:'猫',
    撫:'猫',葉拾:'葉',本棚:'本',選書:'本',便り:'手紙',出発:'道',帰宅:'家',客席:'汽車',誘い:'会話'};
  // Compare observed next-sentence mentions against their base rates.
  // Keep this bonus small since homophones create false associations.
  function affinity(from,to){
    const a=category[from]||from,b=category[to]||to;
    const count=topics.counts[a]?.[b];
    if(!count)return 0;
    const expected=(topics.targets[a]||1)*topics.targets[b]/topics.pairs;
    return Math.min(1.2,.43*Math.log1p(count/(expected+4)));
  }
  const events=new Map();
  const list=s=>s.split(' ').filter(Boolean);
  // Each verb has a past and a non-past form. The last field gives optional
  // ways of referring back to this event in the *next* sentence.
  function add(id,heads,adverbs,verbs,links,echo){
    events.set(id,{id,heads:list(heads),adverbs:list(adverbs),verbs:list(verbs).map(s=>s.split('/')),
      links:list(links),echo:list(echo)});
  }
  add('空','そらを おおぞらを あおいそらを','ふと しばらく もういちど ぼんやり',
    'みあげた/みあげる ながめていた/ながめている あおいだ/あおぐ','雲 鳥 山','そらをみているうちに ふとめをこらすと');
  add('雲','くもが しろいくもが うすいくもが','ゆっくりと ひがしのほうへ かぜにのって',
    'ながれていった/ながれていく うごきはじめた/うごきはじめる','光 明空 山 鳥','そのくもがとおりすぎると くものきれまにめをやると くもをめでおっているうちに');
  add('光','ひかりが ひざしが やわらかなひかりが','そっと すこしずつ すきまから',
    'さしこんできた/さしこんでくる あたりをてらした/あたりをてらす','影 庭 枝 花','そのひかりのなかで めがあかるさになれてくると');
  add('影','かげが きのかげが えだのかげが','ゆっくり かすかに めのまえで',
    'ゆれていた/ゆれている うごいた/うごく','風 枝 鳥 道','そのかげをめでおっていると かげのうごきにつられてめをあげると');
  add('風','かぜが すずしいかぜが かるいかぜが','ふいに ほおをかすめて ときおり',
    'ふいてきた/ふいてくる ふきぬけた/ふきぬける','枝 鳥 雲 音 葉','かぜがすこしおさまると かぜのむきをたしかめているうちに');
  add('枝','えだが きのえだが ほそいえだが','かすかに めのまえで おおきく',
    'ゆれた/ゆれる しなった/しなる','鳥 葉 声 影','そのえだをよくみると えだのさきにめをやると');
  add('葉','はっぱが このはが ちいさなはっぱが','ひらひらと いちまいだけ めのまえに',
    'まいおりた/まいおりる おちてきた/おちてくる','足 風 葉拾','はっぱのゆくえをめでおっていると きのしたにまいおりたはっぱをみて');
  add('鳥','とりが ことりが ちいさなとりが','いちわだけ はねをひろげて いきおいよく',
    'とびたった/とびたつ そらをよぎった/そらをよぎる','空 声 枝 風 雲','そのとりをめでおっていると はねのおとがとおざかるころ とりのすがたがみえなくなると');
  add('声','とりのこえが ことりのこえが','かすかに ちかくから どこからか',
    'きこえてきた/きこえてくる ひびいた/ひびく','耳 庭 枝 窓 鳥','なきごえがとぎれたとき こえのするほうをみると');
  add('山','やまのりょうせんが やまのすがたが とおくのやまが','うっすらと はっきりと くものあいだから',
    'みえてきた/みえてくる うかびあがった/うかびあがる','雲 鳥 夕方 風','やまのほうをながめていると そのやまのふもとにめをやると');
  add('森','もりのなかへ きぎのあいだへ','ゆっくりと みちにそって すこしずつ',
    'はいっていった/はいっていく あしをふみいれた/あしをふみいれる','声 風 枝 足 光 川音','もりのおくにすすむと きぎのあいだをあるいていると');
  add('雨','あめが こまかいあめが つめたいあめが','ぽつぽつと しずかに また',
    'ふってきた/ふってくる ふりだした/ふりだす','雨音 窓 水滴 外','あめがすこしつよくなると あめがやむのをまつあいだ');
  add('雨音','あまおとが あめのおとが','きゅうに さっきよりも すこしずつ',
    'おおきくなった/おおきくなる つよくなった/つよくなる','窓 水滴 外','そのおとにみみをすましていると あまおとがすこししずまると');
  add('水滴','しずくが あめのしずくが おおきなしずくが','のきさきから ひとつずつ ぽたりと',
    'おちてきた/おちてくる したたりおちた/したたりおちる','水溜 雨音 庭','しずくのおちたところをみると そのしずくをみているうちに');
  add('水溜','みずたまりに みちのみずたまりに','ちいさな いくつもの まるい',
    'わがひろがった/わがひろがる なみがたった/なみがたつ','雨止 明空','みずたまりのわがきえるころ みなものゆれがおさまると');
  add('雨止','あめが あれほどふっていたあめが','いつのまにか ようやく',
    'やんだ/やむ あがった/あがる','明空 雲 声 光','あめあがりのそらをみあげると あまおとがきえてしばらくすると');
  add('窓','まどを へやのまどを','そっと すこしだけ おもいきって おおきく',
    'あけた/あける ひらいた/ひらく あけてみた/あけてみる','風 光 声 雨音 猫','まどべにたっていると まどからそとをのぞくと');
  add('外','まどのそとを そとを','じっと しばらく ぼんやり',
    'ながめていた/ながめている みていた/みている のぞいてみた/のぞいてみる','庭 猫 雨 雪 鳥 光','まどのむこうにめをこらすと そとのようすをみていると');
  add('雪','ゆきが しろいゆきが こなゆきが','しんしんと いつのまにか あたりいちめんに',
    'ふっていた/ふっている まいはじめた/まいはじめる','窓 足 庭 山','ゆきがやんだころ ゆきのなかにめをこらすと');
  add('庭','にわのほうへ にわのすみに うえこみのほうに','ふと そっと もういちど',
    'めをやった/めをやる しせんをうつした/しせんをうつす','猫 花 鳥 枝 影','にわのすみをよくみると にわをながめているうちに');
  add('猫','ねこが こねこが しろいねこが','こちらをみながら ゆっくりと しっぽをたてて',
    'ちかづいてきた/ちかづいてくる あるいてきた/あるいてくる','撫 猫声 猫目','そのねこのそばにしゃがむと ねことめがあうと');
  add('猫目','ねこは こねこは','ゆっくり こちらをみて ねむそうに',
    'めをほそめた/めをほそめる まばたきをした/まばたきをする','撫 猫声 外','ねこがめをとじたあとで そのかおをしばらくみていると');
  add('撫','せなかを ねこのせなかを','そっと ゆっくりと てのひらで',
    'なでた/なでる なでてみた/なでてみる','猫声 猫目','なでていたてをとめると しばらくそうしていると');
  add('猫声','ねこが こねこが','ちいさなこえで あまえるように いちどだけ',
    'ないた/なく のどをならした/のどをならす','猫目 外','ねこがふいにそとをむいたので ねこのしせんをたどって');
  add('桜','さくらが さくらのはなが やまざくらが','いっせいに えだのさきまで みごとに',
    'さいた/さく さいていた/さいている','花見 花弁 鳥','そのさくらのしたにたつと さくらのきにちかづくと はなのむこうをのぞくと');
  add('花','はなが しろいはなが ちいさなはなが','ひとつだけ ひっそりと ならんで',
    'さいていた/さいている かぜにゆれていた/かぜにゆれている','花見 風 花弁 庭','そのはなにかおをちかづけると はなのそばにしゃがむと');
  add('花見','はなを えだのさきのはなを','しばらく じっと ちかくで',
    'ながめた/ながめる みつめていた/みつめている','花弁 風 枝 声','はなからめをはなすと そのはなをみていると');
  add('花弁','はなびらが うすいはなびらが','ひらひらと いちまいだけ かぜにのって',
    'まいおりた/まいおりる ちっていった/ちっていく','影 風 足 鳥','そのはなびらをめでおうと はなびらのむこうにめをやると');
  add('道','みちを こみちを ほそいみちを','ゆっくりと しばらく きょろきょろしながら',
    'あるいていた/あるいている あるいていった/あるいていく','足音 鳥 川音 店 風 坂 森 駅','そのみちをもうすこしすすむと みちのさきにめをこらすと みちのかどをまがったところで');
  add('坂','さかを ゆるやかなさかを','いっぽずつ そのまま いきをきらして',
    'のぼった/のぼる のぼっていった/のぼっていく','山 海 風 空','さかのうえでたちどまると さかをのぼりきったところで');
  add('足','あしを','おもわず ぴたりと ちょっと',
    'とめた/とめる','川音 声 足音 空 耳','たちどまってあたりをみまわすと そのばにたったまま');
  add('耳','みみを','じっと しばらく そっと',
    'すませた/すませる かたむけた/かたむける','声 足音 音 川音','しばらくみみをすましていると ほかのものおとがしずまると');
  add('音','ちいさなおとが かすかなおとが','うしろのほうから どこからか すぐそばで',
    'した/する きこえた/きこえる','耳 足 猫 鳥','そのおとにきづいたとき おとのするほうにめをやると');
  add('足音','あしおとが だれかのあしおとが','うしろから すぐそばまで すこしずつ',
    'ちかづいてきた/ちかづいてくる','振向 人 呼声','あしおとがぴたりとやんだとき そのあしおとがやんだとき');
  add('振向','うしろを うしろのほうを','そっと おそるおそる もういちど',
    'ふりかえった/ふりかえる','人 猫 犬','ふりかえったひょうしに うしろをよくみると');
  add('人','ひとりのおとこが みおぼえのあるひとが','すぐうしろに みちのむこうに すこしはなれたところに',
    'たっていた/たっている','挨拶 呼声 笑顔','そのひととめがあうと そのひとがこちらにきづくと');
  add('挨拶','あたまを ぼうしをとってあたまを','ちょっと かるく',
    'さげた/さげる','笑顔 呼声 会話','あいさつをかわすと かおをあげると');
  add('呼声','ひとのこえが だれかのよぶこえが','すぐちかくで うしろから かすかに',
    'きこえた/きこえる きこえてきた/きこえてくる','振向 人 足','そのこえがもういちどきこえたとき だれだろうとおもったとき');
  add('二人','ふたりは ふたりのわかいしんしは','しばらく おもわず そっと',
    'かおをみあわせた/かおをみあわせる めをみあわせた/めをみあわせる','会話 出発','ふたりのめがあったとき しばらくのちんもくのあとで');
  add('笑顔','そのひとは あいては','にっこりと うれしそうに ちょっとてれたように',
    'わらった/わらう','会話 出発 誘い','おたがいのきんちょうがほぐれたところで ひとしきりわらったあとで');
  add('会話','ふたりは わたしたちは','こごえで ゆっくりと しばらく',
    'はなしをした/はなしをする ことばをかわした/ことばをかわす','出発 夕方 誘い','はなしがひとくぎりつくと そんなはなしをしているうちに');
  add('出発','ふたりは わたしたちは','ならんで だまって ゆっくり',
    'あるきだした/あるきだす みちをたどった/みちをたどる','坂 川音 橋 店','ふたりでしばらくあるくと ならんであるいているうちに');
  add('川音','みずのおとが かわのながれるおとが','とおくから ちかくから かすかに',
    'きこえた/きこえる きこえてきた/きこえてくる','橋 川 耳','そのおとをたよりにみちをすすむと みずのおとがちかくなるころ');
  add('橋','はしを ちいさなはしを','ゆっくりと みずをみながら',
    'わたった/わたる わたりはじめた/わたりはじめる','川 舟 風','はしのうえからみおろすと はしのまんなかまでくると');
  add('川','かわのながれを かわのみずを','しばらく ぼんやりと じっと',
    'みていた/みている ながめていた/ながめている','水面 舟 葉','そのながれをめでおっていくと かわかみへめをやると');
  add('水面','みなもが みずのひょうめんが','ひかりをうけて きらきらと かすかに',
    'かがやいた/かがやく ひかっていた/ひかっている','舟 夕方 鳥','そのひかりにめをほそめると みなもをじっとみつめていると');
  add('海','うみを うみのほうを とおくのうみを','ぼんやり しばらく じっと',
    'ながめた/ながめる みつめていた/みつめている','波 舟 水面','うみのほうからかぜがふくと おきのほうにめをこらすと');
  add('浜','うみべを はまべを すなはまを','なみにそって ゆっくりと はだしで',
    'あるいていた/あるいている あるいた/あるく','波 海 風','なみうちぎわにたつと すなのうえにこしをおろすと');
  add('波','なみが しろいなみが','しずかに あしもとまで くりかえし',
    'よせてきた/よせてくる おしよせた/おしよせる','浜 海 鳥','なみがひいたあとで なみのおとにみみをすましながら');
  add('舟','ふねが ちいさなふねが いっそうのふねが','おとをたてずに しずかに ゆっくりと',
    'とおりすぎた/とおりすぎる とおざかっていった/とおざかっていく','水面 鳥 夕方','そのふねがみえなくなるころ ふねのあとをめでおうと');
  add('夕方','ひが ゆうひが','すこしずつ やまのむこうに ゆっくりと',
    'しずんでいった/しずんでいく かたむいた/かたむく','灯り 星空 夜','ひがくれてしまうと そらのあかみがきえるころ');
  add('灯り','あかりが いえのあかりが','ひとつずつ とおくに ぽつりと',
    'ともった/ともる みえはじめた/みえはじめる','夜 道 月 帰宅','そのあかりをたよりにあるいていると ふとあかりからめをはなすと');
  add('夜','よぞらを よるのそらを くらいそらを','ふと しばらく もういちど',
    'みあげた/みあげる あおいだ/あおぐ','星空 月','よぞらにめがなれてくると よぞらをながめていると');
  add('星空','ほしが ちいさなほしが そらのほしが','かすかに ひとつ くものあいだから',
    'またたいた/またたく ひかっていた/ひかっている','月 夜 灯り','そのほしをみつめていると ほしをかぞえているうちに');
  add('月','つきが ほそいつきが','くものあいだから やまのうえに いつのまにか',
    'でていた/でている かおをだした/かおをだす','月光 影 夜','つきがたかくのぼると つきがくものかげにかくれるまえに');
  add('月光','つきのひかりが つきあかりが','うっすらと しずかに',
    'みちをてらした/みちをてらす あたりをてらしていた/あたりをてらしている','影 道 帰宅','そのあかりにめがなれると つきあかりのなかで');
  add('朝','あさのひかりが あさひが','まどから すこしずつ かーてんのすきまから',
    'さしこんできた/さしこんでくる へやをてらした/へやをてらす','窓 庭 外 猫','そのひかりでめをさますと あさのくうきをすおうとおもって');
  add('水紋','みずたまりが ちいさなみずたまりが','あちこちに みちのはしに いくつも',
    'できていた/できている','水溜 雨止 水滴','そのみずたまりをよくみると そこにあまつぶがおちるたびに');
  add('明空','そらが くものあいだのそらが','だんだん すこしずつ いつのまにか',
    'あかるくなった/あかるくなる はれてきた/はれてくる','光 鳥 雲 空','そらのいろがかわるにつれて そのそらをみあげていると');
  add('夜更','よるが しずかなよるが','しだいに いつのまにか',
    'ふけていった/ふけていく','夜 灯り 月','よるがふけるにつれて あたりがしずかになると');
  add('起床','めを ねむいめを','ふと ゆっくりと',
    'さました/さます','朝 声 雨音 窓','まだねぼけたまま ふとんのなかでしばらくまっていると');
  add('家','いえを うちを','ひとりで いつもよりはやく',
    'でた/でる','風 足音 雨 夕方','いえのまえまででると いつものみちをすすんでいくと');
  add('本','ほんを よみかけのほんを','そっと ひざのうえで',
    'とじた/とじる','窓 外 雨音 猫','そのほんをつくえにおくと ほんからかおをあげると');
  add('犬','いぬが こいぬが','にわのすみで とおくで',
    'ほえた/ほえる','足音 声 人 庭','いぬがほえるのをやめると なきごえのほうをみると');
  add('春','はるのかぜが あたたかいかぜが','やさしく ほおをかすめて',
    'ふいてきた/ふいてくる','桜 花 鳥 庭','はるのにおいにさそわれて かぜにゆれるえだをみあげると');
  add('葉拾','そのはっぱを きれいなこのはを','そっと ゆびさきで いちまいだけ',
    'ひろった/ひろう てにとった/てにとる','枝 風 本','はっぱをひかりにすかしてから てのひらからはっぱがはなれると');
  add('店','みちぞいのみせに ちいさなみせに みなれたみせに','ふらりと ひさしぶりに',
    'たちよった/たちよる はいってみた/はいってみる','本棚 机 友人','みせのおくをのぞくと いりぐちでたちどまると');
  add('本棚','ほんだなに たなのいちばんうえに','ずらりと ぎっしり',
    'ほんがならんでいた/ほんがならんでいる','頁 選書','ふるいほんのせびょうしがきになって たなからいっさつぬきだして');
  add('選書','きになるほんを うすいほんを あおいひょうしのほんを','そっと なんとなく',
    'てにとった/てにとる ひらいてみた/ひらいてみる','頁 挿絵 紙片','ひょうしのえにひかれて はじめのすうぎょうをよんでから');
  add('頁','ほんのぺーじを ぺーじを','いちまいずつ ゆっくり ゆびさきで',
    'めくった/めくる めくってみた/めくってみる','挿絵 紙片','てをとめてよくみると ぺーじのすみのほうに');
  add('挿絵','ふねのえが ふるいまちのえが きしゃのえが ちいさなさしえが','こまかいせんで いちめんに',
    'かいてあった/かいてある えがかれていた/えがかれている','本 頁','そのえをしばらくながめてから えのすみのなまえをたしかめて');
  add('紙片','ちいさなかみきれが いちまいのしゃしんが ふるいしおりが','はらりと ひざのうえに',
    'おちてきた/おちてくる すべりおちた/すべりおちる','日付','ひろってうらがえしてみると うらがわのすみっこに');
  add('日付','ふるいひづけが だれかのなまえが みじかいことばが','えんぴつで ちいさなじで うすいすみで',
    'かいてあった/かいてある のこっていた/のこっている','本 頁','かすれたじをゆびでなぞってから さっきのぺーじにはさみなおして');
  add('帰宅','いえに うちに','ようやく いつもよりおそく いそいで',
    'かえりついた/かえりつく もどった/もどる','机 猫 手紙 湯','くつをぬいでへやにはいると へやのでんきをつけると');
  add('机','まどぎわのいすに つくえのまえに','ゆっくりと ほっとして',
    'こしかけた/こしかける すわった/すわる','選書 外 手紙 湯','てをのばして ひといきついてから');
  add('手紙','とどいたばかりのてがみを てがみを ふうとうを','そっと はさみで',
    'あけた/あける あけてみた/あけてみる','便り 紙片','ふうとうのなかには びんせんをひろげると');
  add('便り','たびさきのようすが うまれたまちのことが なつかしいなまえが','まるいじで ちいさなじで びっしりと',
    'かいてあった/かいてある','返事 外','さいごのいちぎょうまでよんでから てがみをよみかえしながら');
  add('返事','へんじを みじかいてがみを','さっそく おもいつくままに えんぴつで',
    'かきはじめた/かきはじめる かいた/かく','窓 外 湯','ことばにつまっててをとめると ひといきいれようとおもって');
  add('湯','あたたかいおちゃを こうちゃを こーひーを','ゆっくり すこしずつ ひとくちだけ',
    'のんだ/のむ くちにはこんだ/くちにはこぶ','外 窓 本 夕方','かっぷをおいてから ゆげのむこうにめをやると');
  add('駅','えきのほうへ ちかくのえきまで','あしをはやめて こばしりで',
    'いった/いく むかった/むかう','汽車 友人','えきのほーむにでてみると きっぷをかってまっていると');
  add('汽車','きしゃが でんしゃが れっしゃが','おとをたてて ゆっくりと むこうから',
    'はいってきた/はいってくる すべりこんできた/すべりこんでくる','客席 人','とびらがひらくのをまって のりこんであたりをみまわすと');
  add('客席','まどぎわのせきに あいているせきに','にもつをおろして ほっとして',
    'すわった/すわる こしをおろした/こしをおろす','外 山 海','れっしゃがうごきはじめると しゃそうにかおをよせると');
  add('友人','むかしのともだちに かおなじみのひとに がっこうのともだちに','ばったり ぐうぜん おもいがけず',
    'であった/であう あった/あう','挨拶 会話 誘い','ひさしぶりにかおをあわせたので むこうもわたしにきづいて');
  add('誘い','あいてが ともだちが そのひとが','きゅうに わらいながら',
    'おちゃにさそってくれた/おちゃにさそってくれる ちかくのみせをおしえてくれた/ちかくのみせをおしえてくれる',
    '店 湯','せっかくなのでふたりで はなしのつづきをききたくて');
  // Conditional transitions. A window shows the street when rain has
  // already been mentioned; the same view changes after dark.
  const outside=new Set(list('窓 外 庭'));
  const rain=new Set(list('雨 雨音 水滴 水溜 水紋'));
  const night=new Set(list('夜 夜更 星空 月 月光 灯り'));
  const actor=new Set(list('空 森 窓 外 庭 撫 花見 道 坂 足 耳 振向 挨拶 橋 川 海 浜 夜 起床 家 本 葉拾 店 選書 頁 帰宅 机 手紙 返事 湯 駅 客席 友人'));
  const reasons=new Set(list('雨/窓 雨/外 雨音/窓 雨音/外 音/耳 音/足 足音/振向 呼声/振向 呼声/足 声/耳 声/庭 声/窓 川音/耳 雪/窓 雪/足 友人/会話 友人/挨拶'));
  const duration=new Set(list('道 森 夜更 雲 夕方 坂 波 舟 川 海 浜 朝 雨音'));
  const people=new Set(list('二人 出発 会話'));
  // When the main clause is a new observation, refer to the place or
  // object in the preceding sentence rather than introducing a new actor.
  const bridges={
    '空/雲':'みあげたそらのまんなかで',
    '外/庭':'なにかがうごいたようなきがして',
    '花/花見':'どんなかおりがするのかきになって',
    '湯/外':'かっぷをりょうてでつつみながら',
    '葉拾/枝':'どのきからおちたのかとみあげると',
    '影/道':'ゆれるかげをふまないように',
    '影/帰宅':'ながくのびたかげをふみながら',
    '道/駅':'れっしゃのじこくがきになって',
    '道/店':'みちのとちゅうでおなかがすいたので',
    '道/帰宅':'あしもとにきをつけながら',
    '道/森':'みちのわきにいりぐちをみつけて',
    '道/坂':'さらにさきのけしきがみたくて',
    '道/風':'みちがひらけたところで',
    '友人/誘い':'おたがいのきんきょうをはなしていると',
    '枝/鳥':'ゆれているえだから',
    '枝/葉':'えだがしなったひょうしに',
    '庭/猫':'うえこみのかげから',
    '耳/音':'あたりがしずまりかえると',
    '声/耳':'もっとよくききたくて',
    '声/窓':'こえのぬしをたしかめたくて',
    '声/庭':'なきごえをたよりに',
    '声/枝':'こえのするほうをみあげたら',
    '猫目/外':'ねこがなにをみていたのかきになって',
    '客席/外':'れっしゃにゆられながら',
    '客席/海':'れっしゃがとんねるをぬけたところで',
    '橋/川':'はしのうえでたちどまって',
    '海/波':'すなはまにおりてみると',
    '空/山':'そらとやまのさかいにめをこらすと',
    '雲/明空':'そのくもがとおりすぎると',
    '雨/外':'ふりかたがきになって',
    '月/夜':'つきのまわりのほしをさがして',
    '星空/夜':'ほしのかずをかぞえようとおもって',
    '風/窓':'どこからかぜがはいるのかたしかめるために',
    '足/耳':'そこにたったまま',
    '山/風':'やまのほうから',
    '猫声/外':'ねこがまどのほうをむいたので',
    '月/月光':'くもがつきのまえをとおりすぎると',
    '本/外':'ものがたりのよいんにひたりながら',
    '手紙/紙片':'びんせんをとりだしたひょうしに',
    '紙片/日付':'ひろってうらがえしてみると',
    '汽車/人':'とびらがひらくとそこに',
    '誘い/湯':'はいったみせでさっそく',
    '本棚/頁':'いちばんはしのほんをぬきだして',
    '葉/葉拾':'かたちがおもしろかったので',
    '雲/山':'くもがとおりすぎたあとには',
    '山/雲':'やまのてっぺんをかすめるように',
    '山/鳥':'やまのほうからこちらへむかって',
    '雲/鳥':'さっきのくもをおいかけるように',
    '鳥/空':'そのとりがどこへいくのかきになって',
    '山/夕方':'そのやまのむこうへ',
    '風/枝':'かぜがふくたびに',
    '風/葉':'かぜにふかれて',
    '風/雲':'そのかぜにおされるように',
    '葉/足':'おちてきたはっぱがきになって',
    '枝/声':'ゆれているえだのむこうから',
    '桜/花見':'さくらのきのしたでたちどまって',
    '花見/花弁':'かおをちかづけたひょうしに',
    '花弁/風':'はなびらをまきあげるように',
    '光/影':'ひかりがさしたところに',
    '朝/窓':'あさのくうきをいれようとおもって',
    '朝/外':'あかるさにめがなれてから',
    '窓/光':'あけたばかりのまどから',
    '外/猫':'まどのすぐしたを',
    '猫/猫目':'こちらもじっとみつめかえすと',
    '猫目/撫':'ねむりをじゃましないように',
    '猫声/猫目':'もういちどなまえをよぶと',
    '雨音/外':'あめがどれくらいふっているのかきになって',
    '雨音/窓':'あめのようすをたしかめようとおもって',
    '水紋/水溜':'そこへあまつぶがおちるたびに',
    '水溜/雨止':'みずたまりをじっとみているうちに',
    '足音/人':'あしおとにきづいてふりむくと',
    '呼声/人':'こえのしたほうをふりむくと',
    '人/挨拶':'めがあったので',
    '会話/出発':'はなしのおわりにうなずいて',
    '川音/橋':'みずのおとをききながら',
    '川/舟':'かわしものほうにめをやると',
    '川音/川':'おとをたよりにきしまでいって',
    '水紋/雨止':'みずたまりをながめているうちに',
    '水紋/水滴':'みずたまりのうえにせりだしたやねから',
    '橋/舟':'はしのしたから',
    '海/舟':'おきのほうにめをこらすと',
    '舟/水面':'ふねがとおったあとだけ',
    '夜/星空':'くらいそらのすみで',
    '夜/月':'よぞらのくものきれまに',
    '月/影':'つきあかりにてらされて',
    '夕方/灯り':'ひがくれかけたまちに'
  };
  const aliases=[
    ['あめ|あまおと|みずたまり','雨'],['そら|あおぞら','空'],['ほし|よぞら|よる','夜'],
    ['つきあかり|つきの','月'],['ゆき','雪'],['しんし|ふたり','二人'],['みち|さんぽ','道'],
    ['ねこ','猫'],['いぬ','犬'],['さくら','桜'],['はなびら|はなが|はなを','花'],
    ['うみ|はまべ','海'],['もり|やま','森'],['かわ|みずの','川'],['かぜ','風'],
    ['まど|へや','窓'],['とり|ことり','鳥'],['でんき|あかり','灯り'],['こえ','呼声'],
    ['あさ|おはよう','朝'],['はる','春'],['ひと|かれ|おんな','人'],
    ['てがみ|ふうとう','手紙'],['ほん|よんで','本'],['えき','駅'],['ともだち','友人']
  ].map(([s,id])=>[new RegExp(s),id]);
  function infer(s){
    for(const [re,id] of aliases)if(re.test(s))return id;
  }
  const heads=[...events.values()].flatMap(e=>e.heads.map(h=>[h,e]))
    .sort((a,b)=>b[0].length-a[0].length);
  // A word can fill a role when the corpus uses it before every required
  // predicate, e.g. both climbing and descending the same kind of terrain.
  const vocabularies=new WeakMap();
  function vocabulary(dict){
    if(vocabularies.has(dict))return vocabularies.get(dict);
    function before(verbs,allowed){
      const sets=list(verbs).map(v=>new Set(dict.preceding(dict.ids.get(v)).map(([i])=>dict.words[i])));
      return [...sets[0]].filter(w=>allowed.test(w)&&sets.every(s=>s.has(w)));
    }
    const routes=before('あるいて',/^(?:みち|まち|おうらい|やま|にわ|きし|よこちょう|かいどう|とおり|こみち|やまみち|ぎんざ|こうえん|よみち)を$/);
    const companions=before('いっしょに',/^(?:ちち|はは|あに|あね|せんせい|ともだち|いもうと|おとうと|おじ|おば|みんな|なかま|おばあさん)と$/);
    const rides=before('のって のった。',/^(?!それ).+に$/);
    const nouns={
      坂:before('のぼって くだって',/^[ぁ-ゖ]{2,}を$/),
      鳥:before('とんで ないて',/^[ぁ-ゖ]{2,}が$/),
      人:before('たって いった。',/^(?!わたし|ひとり)[ぁ-ゖ]{3,}が$/).map(w=>'ひとりの'+w),
      道:routes.filter(w=>!/よみち|ぎんざ|にわ|きし|やま/.test(w))
    };
    const modifiers={};
    for(const noun of list('はなが くもが かぜが えだが あしおとが とりが なみが ほしが さかを あめが あかりが そらを うみを')){
      modifiers[noun]=before(noun,/^.{1,}(?:い|かな|きな|ろな|の)$/)
        .filter(w=>w.length>=3&&!/^(?:わるい|おそろしい|あしたの|いしの|かれの|あかいかぜ|すくいの|かいどうの|ほうの|くさの|よごの|やらいの|あかつきの|まっくらな|よるの|くらい|むすうの|ひとつの)$/.test(w))
        .filter(w=>noun!=='かぜが'||w!=='あかい');
    }
    const result={nouns,modifiers,routes,companions,rides};
    vocabularies.set(dict,result);
    return result;
  }
  function generator(dict,seed,rng){
    const pick=a=>a[Math.floor(rng()*a.length)];
    const recent=[],history=[],cache=new Map(),vocab=vocabulary(dict);
    const spoken=new Set(),clauses=new Map(),moves=new Map(),subjects=new Map();
    let turn=0;
    function remember(text){
      spoken.add(text);
      if(spoken.size>8192)spoken.delete(spoken.values().next().value);
    }
    for(const s of seed.split('。').slice(0,-1))if(s)remember(s+'。');
    // Speech continues indefinitely. Bound even the variable-size indexes.
    function stamp(map,key){
      map.delete(key);
      map.set(key,turn);
      if(map.size>1024)map.delete(map.keys().next().value);
    }
    function penalty(map,key,horizon){
      return Math.max(0,1-(turn-(map.get(key)??-Infinity))/horizon);
    }
    function subject(e){
      const extras=vocab.nouns[e.id];
      const simple=extras?.length&&rng()<.44?pick(extras):pick(e.heads);
      const options=vocab.modifiers[simple];
      if(!options?.length||e.id==='雨止'||rng()>.58)return simple;
      const modifier=pick(options);
      return modifier+simple;
    }
    let prefix=seed.slice(seed.lastIndexOf('。')+1);
    let previous=events.get(infer(seed.slice(0,seed.lastIndexOf('。')+1)));
    if(previous)history.push(previous.id);
    let last;
    const base=flow.generator(dict,seed,rng);
    const polite=/(?:です|ます|ました|でした|ません)(?:か)?。?$/.test(seed);
    function segment(s){
      if(cache.has(s))return cache.get(s);
      const parts=base.describe(s).parts;
      if(cache.size>=1024)cache.delete(cache.keys().next().value);
      cache.set(s,parts);
      return parts;
    }
    // Rescore each clause independently. No cost is accumulated across a
    // comma, and a pronoun need not be frequent after a particular verb.
    function support(units){
      let a,b,total=0;
      for(const unit of units){
        const c=dict.ids.get(unit);
        if(c!=null&&b!=null){
          const edge=dict.following(b,a).find(([id])=>id===c);
          if(edge)total+=Math.log1p(edge[1])*.24;
          if(a!=null&&dict.triple(a,b,c))total+=.85;
        }
        a=b;b=c;
      }
      return total/Math.max(1,units.length-1);
    }
    function phrase(e,head,dependent,reason,noAdv=false,perception=''){
      const [past,present]=pick(e.verbs);
      let ending=past+'。';
      if(dependent){
        const forms=[present+'と、',past+'とき、',past+'ら、'];
        if(/[てで]いる$/.test(present))forms.push(present+'うちに、');
        if(duration.has(e.id))forms.push(past+'ころ、');
        ending=reason?past+'ので、':pick(forms);
        if(e.id==='道')ending=pick(['あるいていると、','あるいていたら、','あるいているうちに、']);
        if(e.id==='桜'||e.id==='花')ending=pick(['さきそろうころ、','さきはじめたころ、','さきそろったので、']);
        if(e.id==='夜更')ending='ふけていくにつれて、';
        if(e.id==='雨'&&!reason)ending=pick(['ふりだすと、','ふりはじめてしばらくすると、']);
        if(e.id==='足音'&&!reason)ending='ちかづいてきたかとおもうと、';
        if(e.id==='川音'&&!reason)ending='きこえるところまでくると、';
        if(e.id==='猫声')ending='ないてそとをむいたので、';
        if(e.id==='二人')ending='かおをみあわせてから、';
      }else if(perception){
        ending=present+perception+'。';
      }else if(polite){
        ending=past.replace(/(?:いた|きた|した|った|た|だ)$/,v=>v==='いた'&&/[てで]いた$/.test(past)?'いました':
          v==='きた'&&/てきた$/.test(past)?'きました':v==='した'?'しました':v+'んです')+'。';
      }else if(rng()<.21&&!people.has(e.id)&&!actor.has(e.id)){
        ending=present+'。';
      }
      let adv=!noAdv&&rng()<.66?pick(e.adverbs):'';
      if(adv==='ふと'&&present==='ながめている')adv='しばらく';
      if(head.includes('だけ')||adv&&head.includes(adv))adv='';
      if(e.id==='猫声'&&dependent)adv='';
      if(e.id==='水滴'&&head.includes('おおきな')&&adv==='ひとつずつ')adv='ぽたりと';
      if(e.id==='桜'&&dependent)adv='';
      if(e.id==='鳥'&&past==='そらをよぎった'&&adv==='はねをひろげて')adv='';
      if(e.id==='足音'&&dependent&&!reason&&adv==='すこしずつ')adv='';
      if(e.id==='人'&&dependent)adv='';
      if((head.includes('ふと')&&adv==='ふと')||/きょうは|そのとき/.test(head)&&adv==='もういちど')adv='';
      if(e.id==='猫声'&&past.includes('のど'))adv='';
      if(e.id==='光'&&past==='あたりをてらした'&&adv==='すきまから')adv='';
      const parts=[...segment(head),...segment(adv),...segment(ending)];
      return {parts,text:head+adv+ending,score:support(parts),adv,ending};
    }
    function inScene(set){return history.slice(-4).some(x=>set.has(x))}
    function links(e){
      if(outside.has(e.id)&&inScene(rain)&&!history.slice(-3).includes('雨止'))return list('水紋 水滴 雨止');
      if(outside.has(e.id)&&inScene(night))return list('月光 月 星空 灯り');
      if(e.id==='影'&&inScene(night))return list('風 月光 道 帰宅');
      if(e.id==='道'&&inScene(night))return list('帰宅 足音 灯り 駅');
      if(e.id==='外'&&history.slice(-3).includes('客席'))return list('山 海 川 雨 夕方');
      if(e.id==='外'&&history.slice(-4).includes('猫声'))return list('鳥 犬 雨');
      if(e.id==='葉拾')return list('枝 鳥 風');
      if(e.id==='風'&&inScene(rain))return list('雨音 水滴 窓');
      if(e.id==='風'&&inScene(night))return list('夜 月光 灯り');
      if(e.id==='空'&&inScene(night))return list('星空 月 雲');
      if(e.id==='雲'&&inScene(night))return list('星空 月 風');
      if(e.id==='庭'&&history.includes('桜'))return list('桜 花弁 鳥 枝');
      if(e.id==='庭'&&!inScene(rain))return list('猫 犬 花 桜 鳥 枝 影');
      if(e.id==='雨'&&history.includes('窓'))return list('雨音 水滴 水紋');
      if(e.id==='風'&&history.includes('桜'))return list('花弁 枝 鳥');
      if(e.id==='庭'&&history.includes('猫'))return list('猫目 影 枝');
      return e.links;
    }
    function follow(e){
      const pool=links(e);
      const fresh=pool.filter(x=>!history.slice(-4).includes(x));
      return events.get(pick(fresh.length?fresh:pool));
    }
    function echo(from,to){
      const name=recent.at(-1)?.head||'';
      if(from.id==='鳥'&&name==='からすが'&&to.id==='声')return 'からすがとおくへとびさると';
      if(from.id==='花'&&name.endsWith('のはなが')&&to.id==='花見')return 'その'+name.slice(0,-4)+'にひかれて';
      if(from.id==='枝'&&name.endsWith('のえだが')&&to.id==='鳥')return 'その'+name.slice(0,-1)+'のさきから';
      if(from.id==='坂'&&name.endsWith('を'))return name+'のぼりきったところで';
      if(from.id==='道'&&!actor.has(to.id)&&name.endsWith('を')&&!name.includes('みち'))return 'そのままもうすこしすすむと';
      if(from.id==='本棚'&&to.id==='選書')return 'せびょうしをじゅんにながめながら';
      if(from.id==='手紙'&&to.id==='便り')return 'びんせんをひろげると';
      if(from.id==='鳥'&&to.id==='枝')return 'とりがとびたったあとのきで';
      if(from.id==='雨止'&&to.id==='声')return 'あまおとがやんだとたんに';
      if(from.id==='葉'&&to.id==='風')return 'はっぱがじめんにつくまえに';
      if(from.id==='本'&&to.id==='猫')return 'ひざのうえにほんをおいたとたん';
      if(from.id==='川音'&&to.id==='耳')return 'みずのおとがどこからするのかきになって';
      if(from.id==='月光'&&to.id==='帰宅')return 'つきあかりをたよりにして';
      if(from.id==='灯り'&&to.id==='帰宅')return 'そのあかりをめじるしにして';
      if(from.id==='足音'&&to.id==='呼声')return 'あしおとがうしろでとまると';
      const link=bridges[from.id+'/'+to.id];
      if(link)return link;
      if(outside.has(from.id)&&to.id==='水紋')
        return pick(['さっきまでかわいていたみちに','まどのしたのみちには','いつもあるいているみちに']);
      if(from.id==='雨'&&to.id==='窓')return pick(['あめのようすをみようとおもって','あまおとがきゅうにおおきくなったので']);
      if(from.id==='窓'&&to.id==='風')return 'あけたまどのすきまから';
      if(from.id==='雲'&&to.id==='光')return 'そのくものきれまから';
      if(from.id==='桜'&&to.id==='花弁')return 'そのさくらのきのしたにたつと';
      if(from.id==='鳥'&&to.id==='声')return 'とんでいったほうから';
      if(actor.has(to.id)&&!reasons.has(from.id+'/'+to.id)){
        const action=from.echo.filter(x=>/て$|ので$|ながら$|たまま$|あとで$|から$/.test(x));
        if(action.length)return pick(action);
      }
      if(from.id==='足音'&&to.id==='振向')return 'だれのあしおとだろうとおもって';
      return pick(from.echo);
    }
    function identify(text){
      if(!text)return null;
      if(text.endsWith('、'))return {pause:true,topic:events.get(infer(text))};
      const match=heads.find(([h])=>text.endsWith(h));
      if(match)return {head:text,topic:match[1]};
      const starts=[
        [/^(?:わたし|ぼく|かれ|かのじょ|きみ|おれ)は$|^(?:きょうは|そのとき|とつぜん|ふと|あるひ)$/, '空 家 窓 足 道 本'],
        [/^(?:しずかな|しずかなよる)$/, '夜更'],
        [/^(?:さくら|さくらの|さくらのはな)$/, '桜'],[/^(?:あさの|あさ)$/, '朝'],
        [/^(?:ふたり|ふたりのわかいしんし)$/, '二人'],[/^(?:あめ|こまかいあめ)$/, '雨'],
        [/^あめの$/, '雨音'],[/^ねこ$/, '猫目'],[/^いぬ$/, '犬'],[/^そら$/, '空'],
        [/^ほし$/, '星空'],[/^よるの$/, '夜'],[/^やまの$/, '山'],[/^はるの$/, '春'],
        [/^うみの$/, '海'],[/^みずの$/, '川音'],[/^(?:ふね|おおきなふね)$/, '舟'],
        [/^てがみ$/, '手紙'],[/^ほん$/, '本'],[/^えき$/, '駅'],[/^ともだち$/, '友人']
      ];
      for(const [pattern,options] of starts)if(pattern.test(text)){
        const items=list(options);
        const topic=events.get(items.length===1?items[0]:pick(items));
        const head=topic.heads.find(h=>h.startsWith(text))||(text.endsWith('ふね')?text+'が':text+topic.heads[0]);
        return {topic,head};
      }
      // For free-form input, preserve C's original completion, including
      // questions. Recover its final topic before generating another line.
      return null;
    }
    // Recall a related experience. Locations, companions and transport are
    // sampled from case-marked dictionary entries. Keep the referent for
    // the next sentence, even if a different place was mentioned in passing.
    const recall={
      空:'そらのいろ',雲:'くものかたち',鳥:'とりのすがた',声:'なきごえ',風:'かぜのにおい',
      海:'なみのおと',波:'なみのおと',舟:'ふねのすがた',山:'やまのかたち',雨音:'あまおと',
      道:'みちのけしき',足音:'あしおと',花:'はなのいろ',桜:'さくらのにおい',花弁:'はなびら',
      月:'つきのいろ',星空:'ほしぞら',灯り:'あかり',挿絵:'え',日付:'ひっせき',便り:'てがみ',
      川音:'みずのおと',雪:'ゆきげしき',夕方:'ゆうやけ',湯:'かおり',坂:'さかみち',汽車:'ひびき'
    };
    function recollect(){
      const clue=recall[previous.id],who=pick(vocab.companions);
      const sensory=/(?:おと|[こご]え|ひびき)$/.test(clue)?'きく':/(?:におい|かおり)$/.test(clue)?'かぐ':'みる';
      const before=pick(['この','そんな','あの'])+clue;
      const ride=pick(vocab.rides),path=pick(vocab.routes);
      const memory=pick([who+path+'あるいたこと',who+ride+'のったときのこと',
        who+'いっしょに'+path+'あるいたひ',who+'でかけた'+pick(['あさ','なつ','あき','ひ'])+'のこと']);
      let first,second;
      if(rng()<.58){
        first=before+'を'+sensory+'と';
        second=memory+pick(['をおもいだす','をおもいだした','がなつかしくなった']);
      }else{
        first=pick(['むかし'+who+path+'あるいたときも',who+ride+'のったひにも',who+'でかけたかえりにも']);
        second=pick(['こんな','よくにた','これとよくにた'])+clue+'を'+
          ({みる:'みた',きく:'きいた',かぐ:'かいだ'})[sensory]+pick(['','きがする','おぼえがある']);
      }
      const text=first+'、'+second+'。';
      if(text.length>48||spoken.has(text))return;
      const parts=segment(text);
      return {text,parts,score:support(parts)-.06*Math.abs(35-text.length),kind:'memory',b:previous,
        head:recent.at(-1).head,move:'回想/'+previous.id};
    }
    function build(init,lead,kind){
      if(kind==='memory')return recollect();
      const a=init?.topic|| (previous?follow(previous):events.get(pick(list('空 窓 道 風 起床 家'))));
      const head=init?.head||subject(a);
      let b=a,score=previous?affinity(previous.id,a.id):0,left='',connector='',adverb='',perception='';
      if(init?.pause){
        b=init.topic?follow(a):a;
        left=lead;
      }else if(kind==='pair'){
        b=follow(a);
        const reason=reasons.has(a.id+'/'+b.id);
        if(!lead&&previous&&!reason&&/^(?:葉|友人|駅|誘い|会話|紙片|選書|返事|雨止|人|出発|猫声|挿絵|日付|湯|葉拾|便り|店|帰宅|本棚|本|猫目|笑顔|花弁|水紋|月|灯り)$/.test(a.id))return;
        if(actor.has(a.id)&&actor.has(b.id)&&!reason&&a.links.some(id=>!actor.has(id)))return;
        if(a.id==='道'&&actor.has(b.id)||a.id==='影'&&actor.has(b.id))return;
        const first=phrase(a,head,true,reason);
        left=first.text;score+=first.score;adverb=first.adv;
        if(a.id==='外'&&/ねこは/.test(head)){
          if(!['雨','雪','鳥'].includes(b.id))return;
          left=head+'ながめながら、';
          perception=b.id==='鳥'?'のをめでおっていた':'のをじっとみていた';
        }else if(/^(?:わたし|かれ|かのじょ|ぼく|きみ|おれ)は/.test(head)&&actor.has(a.id)&&!actor.has(b.id)){
          perception='のにきづいた';
        }
        if(a.id==='桜'&&b.id!=='花見'&&left.endsWith('ので、'))return;
        connector=first.ending.slice(-3);
      }else if(kind==='echo'){
        left=echo(previous,a)+'、';
        connector=left.slice(-3);
      }
      let mainHead=b===a?head:subject(b);
      if(people.has(b.id)&&(people.has(a.id)||people.has(previous?.id)))mainHead='';
      if(kind==='echo'&&previous.id==='水紋'&&b.id==='水溜')mainHead='みなもに';
      if(kind==='echo'&&previous.id==='人'&&b.id==='笑顔')mainHead='';
      if(kind==='echo'&&previous.id==='坂'&&b.id==='山'&&left.startsWith('やまを'))return;
      if(b.id==='花見'&&/はな|さくら/.test(left))mainHead='はなを';
      if(kind==='pair'&&a.id==='鳥'&&b.id==='声')mainHead='なきごえが';
      if(b.id==='人'&&recent.at(-1)?.text.includes('ふたりのあしおと'))mainHead='ふたりのおとこが';
      if(b.id==='猫目'&&left.includes('ねこ'))mainHead='ねこは';
      if(kind==='echo'&&previous.id==='鳥'&&b.id==='声')mainHead='なきごえが';
      if(kind==='echo'&&previous.id==='誘い'&&b.id==='店')mainHead='そのみせに';
      if(b.id==='誘い')mainHead='そのひとが';
      if(b.id==='明空'&&left.includes('くも'))mainHead='そらが';
      if(b.id==='花見'&&left.includes('かおをちかづけると'))return;
      if(b.id==='鳥'&&left.includes('から')&&!left.includes('むかって'))mainHead='ことりが';
      const prefixParts=segment(left);
      const main=phrase(b,mainHead,false,false,b.id==='水紋'&&left.includes('みち')||
        b.id==='山'&&left.includes('くも')||b.id==='猫目'&&left.includes('こちら'),perception);
      const text=left+main.text;
      if(text.length>50||adverb&&main.adv===adverb||spoken.has(text))return;
      if(actor.has(b.id)&&/と、$/.test(left)&&!init?.pause)score-=2.7;
      if(left.includes('から')&&main.adv.includes('から'))return;
      if(left&&main.adv&&left.includes(main.adv))return;
      if(left&&main.adv&&/(から|に|を|へ|で)、$/.test(left)&&/(から|に|を|へ|で)$/.test(main.adv))score-=2;
      if(/(から|に|へ|を)、/.test(left)&&main.adv&&left.endsWith(main.adv.at(-1)+'、'))score-=2;
      if(kind==='pair'&&reasons.has(a.id+'/'+b.id))score+=.85;
      if(kind==='echo'&&bridges[previous.id+'/'+a.id])score+=.75;
      if(kind==='echo'&&inScene(rain)&&b.id==='水紋')score+=2;
      if(/と、/.test(left)&&recent.at(-1)?.text.includes('と、'))score-=1.4;
      if(text.includes('もういちど')&&!previous)score-=3;
      if(/まど.*まど|かぜ.*かぜ|みち.*みち|そら.*そら|やま.*やま/.test(text))score-=2;
      const target=kind==='single'?19:30;
      score+=main.score-.105*Math.abs(target-text.length);
      if(text.length<18)score-=1.5;
      if(left&&left.length<7)score-=.8;
      if(left&&main.text.length<8)score-=.8;
      if(left&&main.text.length>=6&&left.includes(main.text.slice(0,5)))score-=4;
      if(left&&left.slice(0,3)===main.text.slice(0,3))score-=3;
      if(b.id===previous?.id)score-=3;
      if(history.slice(-5).includes(b.id))score-=1;
      for(const row of recent.slice(-5)){
        if(row.text.slice(-5)===text.slice(-5))score-=2;
        if(row.text.slice(0,4)===text.slice(0,4))score-=3;
        if(row===recent.at(-1)&&connector&&row.connector===connector)score-=2;
        if(main.adv&&row.text.includes(main.adv))score-=1;
        for(let i=0;i+7<=text.length;i++)if(row.text.includes(text.slice(i,i+7))){score-=2;break}
      }
      return {parts:prefixParts.concat(main.parts),text,score,connector,kind,a,b,head:mainHead,
        move:(a!==b?a.id:previous?.id)+'/'+b.id};
    }
    function next(){
      const lead=prefix;
      prefix='';
      const init=identify(lead);
      let winner,best=-Infinity;
      if(!lead||init){
        const length=recent.at(-1)?.text.length||0;
        let kind='pair';
        if(!lead&&previous){
          if(length>26&&rng()<.20)kind='single';
          else if(recent.at(-1)?.kind!=='echo'||rng()<.48)kind='echo';
          if(!polite&&turn>=3&&recall[previous.id]&&!recent.slice(-6).some(r=>r.kind==='memory')&&
             vocab.routes.length&&vocab.rides.length&&vocab.companions.length&&rng()<.38)kind='memory';
          if(outside.has(previous.id)&&inScene(rain))kind='echo';
        }
        for(const shape of new Set([kind,'pair','echo','single'])){
          if(shape==='echo'&&(!previous||lead))continue;
          for(let i=0;i<36;i++){
            const row=build(init,lead,shape);
            if(!row)continue;
            let score=row.score-.66*Math.log(-Math.log(Math.max(1e-12,rng())));
            for(const clause of row.text.split('、'))score-=6*penalty(clauses,clause,160);
            score-=3.8*penalty(moves,row.move,55)+2.5*penalty(subjects,row.b.id,22);
            if(score>best){winner=row;best=score}
          }
          if(winner&&best>-5)break;
        }
      }
      if(!winner){
        let text=lead?lead+base():flow.generator(dict,'',rng)();
        if(!lead&&spoken.has(text)){
          const backup=flow.generator(dict,'',rng);
          for(let i=0;i<12&&spoken.has(text);i++)text=backup();
        }
        const b=events.get(infer(text));
        winner={text,parts:base.describe(text).parts,b,kind:'free'};
      }
      remember(winner.text);
      for(const clause of winner.text.split('、'))stamp(clauses,clause);
      if(winner.move)stamp(moves,winner.move);
      if(winner.a&&winner.a!==winner.b)history.push(winner.a.id);
      if(winner.b&&winner.kind!=='memory'){
        history.push(winner.b.id);
        stamp(subjects,winner.b.id);
      }
      turn++;
      while(history.length>8)history.shift();
      previous=winner.b;
      recent.push(winner);
      if(recent.length>8)recent.shift();
      last=winner;
      return winner.text.slice(lead.length);
    }
    next.describe=text=>{
      if(!last||!text.endsWith(last.text))return base.describe(text);
      const parts=base.describe(text.slice(0,-last.text.length)).parts.concat(last.parts);
      return {parts,reading:parts.map(flow.spokenUnit).join('')};
    };
    return next;
  }
  return {generator,vocabulary,affinity};
})();
if(typeof module!=='undefined')module.exports=Scene;
