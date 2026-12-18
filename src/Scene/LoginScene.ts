import { readPhpResponse } from '../auth/PhpResponse';
import { openStartupRecords } from './HomeScene/StartupRecords';
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250082、250056
 * 氏名：武田優人、斎藤永聖
 * ================================== */
import { createSceneFade } from '../utils/ui/scene-fade';
import { getPhpBaseUrl } from '../auth/PhpBaseUrl';
import Phaser from 'phaser';
import { mountAuthLayout } from '../auth/AuthLayout';
import { createRegisterForm } from './RegisterScene';
import {
  mountGoogleSignInButton,
  saveCurrentUser,
  type AuthenticatedUser,
} from '../auth/GoogleSignIn';

/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 受け渡すデータの型と共通設定を定義する
 * ================================== */
interface LoginResponse {
  ok: boolean;
  error?: string;
  user?: AuthenticatedUser;
}

export class LoginScene extends Phaser.Scene {
  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 初期状態と画面キーを設定する
   * ================================== */
  constructor() {
    super('LoginScene');
  }

  create(): void {
    /* === [ 担当 : 250082 武田優人 / 250056 斎藤永聖 ] ===
     * 処理内容 : メールアドレスとパスワードのログインフォームを作る
     * ================================== */
    this.input.enabled = true;
    const navigate = createSceneFade(this);
    const formElement = document.createElement('form');
    formElement.className = 'flower-auth-form';
    formElement.innerHTML = `
      <div class="google-auth-area">
        <div class="google-signin-button" aria-label="Googleアカウントで続ける"></div>
        <p class="google-auth-hint">初回はGoogleアカウントで自動登録されます</p>
      </div>
      <label>
        メールアドレス
        <input name="email" type="email" maxlength="255" autocomplete="email" required>
      </label>
      <label>
        パスワード
        <input name="password" type="password" maxlength="72" autocomplete="current-password" required>
      </label>
      <p class="register-message" aria-live="polite"></p>
      <button type="submit">ログイン</button>
    `;

    const register = createRegisterForm((email) => {
      this.time.delayedCall(1200, () => {
        register.reset();
        const registerMessage = register.querySelector<HTMLParagraphElement>('.register-message')!;
        this.setMessage(registerMessage, '', false);
        const registerSubmit = register.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        registerSubmit.disabled = false;
        registerSubmit.textContent = '作成する';
        formElement.reset();
        formElement.querySelector<HTMLInputElement>('[name="email"]')!.value = email;
        if (message) this.setMessage(message, 'アカウントを作成しました。ログインしてください。', false, true);
        layout.focusLogin();
      });
    });
    const layout = mountAuthLayout(this, formElement, register, navigate);
    const message = formElement.querySelector<HTMLParagraphElement>('.register-message');
    const submitButton = formElement.querySelector<HTMLButtonElement>('button[type="submit"]');
    const { googleButton, googleMessage } = layout;

    let completingLogin=false;
    const finishLogin = (user: AuthenticatedUser): void => {
      if (!message || !submitButton || completingLogin) return;
      completingLogin=true;
      saveCurrentUser(user);
      this.setMessage(message, `${user.name}さん、ようこそ！`, false, true);
      submitButton.disabled = true;
      submitButton.textContent = 'ログイン成功';
      this.time.delayedCall(700, () => {

        openStartupRecords(this,user.id,()=>navigate('HomeScene'),()=>{
          completingLogin=false;submitButton.disabled=false;submitButton.textContent='ログイン';
          this.setMessage(message,'記録の読み込みを取り消しました。',false);
        });
      });
    };

    const disposeGoogleButton = googleButton
      ? mountGoogleSignInButton(googleButton, {
        rememberLogin: layout.rememberLogin,
        onStart: () => {
          this.setMessage(googleMessage, 'Googleアカウントを確認しています。', false);
          if (submitButton) submitButton.disabled = true;
        },
        onSuccess: (user) => {
          this.setMessage(googleMessage, 'ログイン成功', false, true);
          finishLogin(user);
        },
        onError: (text) => {
          this.setMessage(googleMessage, text, true);
          if (submitButton) submitButton.disabled = false;
        },
      })
      : () => undefined;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, disposeGoogleButton);

    /* === [ 担当 : 250056 斎藤永聖 ] ===
     * 処理内容 : 必要なデータを取得して画面へ反映する
     * ================================== */
    formElement.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!message || !submitButton) return;

      const data = new FormData(formElement);
      const email = String(data.get('email') ?? '').trim();
      const password = String(data.get('password') ?? '');

      submitButton.disabled = true;
      submitButton.textContent = '確認中…';
      this.setMessage(message, '登録情報を確認しています。', false);

      try {
        const phpBaseUrl = getPhpBaseUrl();
        const response = await fetch(`${phpBaseUrl}/login.php`, {
          method: 'POST',
      credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, remember: layout.rememberLogin() }),
        });
        const result = await readPhpResponse<LoginResponse>(response);

        if (!response.ok || !result.ok || !result.user) {
          throw new Error(result.error || 'ログインできませんでした。');
        }

        finishLogin(result.user);
      } catch (error) {
        const text = error instanceof Error ? error.message : 'サーバーに接続できませんでした。';
        this.setMessage(message, text, true);
        submitButton.disabled = false;
        submitButton.textContent = 'ログイン';
      }
    });

  }

  /* === [ 担当 : 250056 斎藤永聖 ] ===
   * 処理内容 : 認証の結果やエラーを文字色・表示状態へ反映する
   * ================================== */
  private setMessage(
    element: HTMLParagraphElement,
    text: string,
    isError: boolean,
    isSuccess = false
  ): void {
    element.textContent = text;
    element.classList.toggle('is-error', isError);
    element.classList.toggle('is-success', isSuccess);
  }
}


