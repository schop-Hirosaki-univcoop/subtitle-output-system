<!-- PrivacyNotice.vue: GL 応募フォームの「個人情報の取扱い」の説明（同意のチェックの前に読んでもらう） -->
<template>
  <section class="privacy-notice" aria-labelledby="gl-privacy-notice-title">
    <h3 id="gl-privacy-notice-title" class="privacy-notice__title">個人情報の取扱いについて</h3>
    <p class="privacy-notice__lead">
      このフォームで入力いただく個人情報は、弘前大学生活協同組合 学生委員会が、次のとおり取り扱います。
    </p>
    <dl class="privacy-notice__list">
      <div>
        <dt>取得する情報</dt>
        <dd>氏名、フリガナ、メールアドレス、学年、性別、学部・学科、所属している部活・サークル、参加できる日程、備考</dd>
      </div>
      <div>
        <dt>利用目的</dt>
        <dd>このイベントの GL の選考、班分けなど当日の運営、ご本人への連絡にだけ利用します。</dd>
      </div>
      <div>
        <dt>利用する人</dt>
        <dd>このイベントを運営する弘前大学生活協同組合 学生委員会だけが利用します。</dd>
      </div>
      <div>
        <dt>第三者への提供</dt>
        <dd>法令に基づく場合を除き、ご本人の同意なく第三者に提供しません。</dd>
      </div>
      <div>
        <dt>保管</dt>
        <dd>
          外部のクラウドサービス（国外のサーバー：シンガポール）で保管し、弘前大学生活協同組合 学生委員会だけが見られるようにしています。
          イベントの終了後、運営に必要な期間を過ぎたものは削除します。
        </dd>
      </div>
      <div>
        <dt>開示・訂正・削除</dt>
        <dd>ご希望の場合やご質問は、弘前大学生活協同組合 学生委員会までお知らせください。</dd>
      </div>
    </dl>
    <p class="privacy-notice__policy">
      そのほかの取扱いは、
      <a :href="policyUrl" target="_blank" rel="noopener noreferrer">弘前大学生活協同組合 個人情報保護方針</a>
      に従います。
    </p>
  </section>
</template>

<script setup>
/** 弘前大学生協の個人情報保護方針（2022年10月1日制定） */
const policyUrl = 'https://www.hirosaki.u-coop.or.jp/home/privacypolicy/';
</script>

<style scoped>
.privacy-notice{
  display:grid;
  gap:var(--space-related);
  padding:var(--padding-surface);
  border:0.0625rem solid rgba(78,122,186,.36);
  border-radius:var(--radius-surface);
  background:rgba(12,20,36,.6);
  font-size:0.875rem;
  line-height:1.6;
}
.privacy-notice__title{
  margin:0;
  font-size:1rem;
}
.privacy-notice__lead,
.privacy-notice__policy{
  margin:0;
}
.privacy-notice__list{
  display:grid;
  gap:var(--space-related);
  margin:0;
}
</style>
