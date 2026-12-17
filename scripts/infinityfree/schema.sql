SET NAMES utf8mb4;
CREATE TABLE `users` (
    `id` INT NOT NULL AUTO_INCREMENT COMMENT 'ユーザーid',
    `name` VARCHAR(255) NOT NULL COMMENT '名前',
    `email` VARCHAR(254) NOT NULL COMMENT 'メールアドレス',
    `google_sub` VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'Googleアカウントの識別子',
    `password_hash` TEXT NOT NULL COMMENT 'パスワードハッシュ',
    `coin` INT NOT NULL DEFAULT 0 COMMENT 'コインの所持数',
    `items` JSON NULL COMMENT 'アイテムの所持数',
    `last_login` TIMESTAMP NULL DEFAULT NULL COMMENT '最終ログイン日',
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '登録日',
    `update_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新日',
    `HP` INT NULL COMMENT 'HP',
    `MP` INT NULL COMMENT 'MP',
    `P_ATK` INT NULL COMMENT '物理攻撃',
    `M_ATK` INT NULL COMMENT '魔法攻撃',
    `P_DEF` INT NULL COMMENT '物理防御',
    `M_DEF` INT NULL COMMENT '魔法防御',
    `REG` INT NULL COMMENT '回復力',
    `SPD` INT NULL COMMENT '素早さ',
    `CRT` FLOAT NULL COMMENT 'クリティカル率',
    `EVA` FLOAT NULL COMMENT '回避率',
    `CD` INT NULL COMMENT 'クリティカルダメージ',
    `LEVEL` INT NULL COMMENT 'レベル',
    `form_data1` INT NULL COMMENT '編成済みのキャラID。未編成はNULL',
    `form_data2` INT NULL COMMENT '編成済みのキャラID。未編成はNULL',
    `form_data3` INT NULL COMMENT '編成済みのキャラID。未編成はNULL',
    `form_data4` INT NULL COMMENT '編成済みのキャラID。未編成はNULL',
    `chara_data` JSON NULL COMMENT 'キャラのデータ状況',
    `stage_data` JSON NULL COMMENT 'ステージの攻略状況',
    PRIMARY KEY (`id`),
    UNIQUE KEY users_email_unique (`email`),
    UNIQUE KEY users_google_sub_unique (`google_sub`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE auth_sessions (
 token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 user_id INT NOT NULL,
 expires_at DATETIME NOT NULL,
 PRIMARY KEY (token_hash),
 INDEX auth_sessions_user_id (user_id),
 INDEX auth_sessions_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE player_flowers (
  user_id BIGINT UNSIGNED NOT NULL,
  flower_id INT NOT NULL,
  contracted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  level INT UNSIGNED NOT NULL DEFAULT 1,
  exp BIGINT UNSIGNED NOT NULL DEFAULT 0,
  skill_level INT UNSIGNED NOT NULL DEFAULT 1,
  skill_exp INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, flower_id)

) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE player_skill_states (

  user_id INT NOT NULL,
  flower_id INT UNSIGNED NOT NULL,
  mp INT UNSIGNED NOT NULL,
  cooldown_until BIGINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, flower_id),
  CONSTRAINT player_skill_states_user_fk
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
