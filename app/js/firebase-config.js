/* Firebase の設定（受講生とつなぐ機能で使います）
   「受講生とつなぐ準備\準備の手順.txt」の手順４で、Firebase のコンソールに出るコードのうち、
   「const firebaseConfig」で始まり「};」で終わるかたまりをコピーして、この下の同じかたまりと置き換えてください。
   同じファイルを「受講生ページ（アップロード用）」フォルダにも入れて、index.html といっしょにウェブサーバーに置きます。
   これはプロジェクトの場所を示す値で、パスワードではありません。読み書きの制限は、Realtime Database のルールでかけます。 */
const firebaseConfig = {
  apiKey: "ここに貼り付け",
  authDomain: "ここに貼り付け",
  databaseURL: "ここに貼り付け",
  projectId: "ここに貼り付け",
  storageBucket: "ここに貼り付け",
  messagingSenderId: "ここに貼り付け",
  appId: "ここに貼り付け"
};

/* ↓ ここから下は変えないでください */
window.SA_FIREBASE = { sdkVersion: '13.4.0', config: firebaseConfig };
