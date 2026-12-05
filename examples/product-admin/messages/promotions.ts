import { defineMessages } from '@migaia/part-host'

/** Localized copy of the promotions page (`en` and `zh`). */
export const promotionsMessages = {
  en: {
    promoControlsCardTitle: 'Promotion designer',
    promoControlsCardDescription:
      'Set the campaign banner headline, motion speed and motion preset, and estimate the audience uplift.',
    promoHeadlineInputPlaceholder: 'Campaign headline...',
    promoSpeedSliderCaption: 'Motion speed',
    promoSpeedSliderLabel: 'Motion speed',
    promoReducedSwitchLabel: 'Reduced Motion',
    btnOpenStorefrontLabel: 'Open Storefront Preview',
    btnPresetPopLabel: 'Preset: Pop',
    btnPresetSlideLabel: 'Preset: Slide',
    btnPresetFadeLabel: 'Preset: Fade',
    promoWaapiGraphicsCardTitle: 'Campaign banner and badge',
    promoWaapiGraphicsCardDescription: 'The banner moves at the motion speed set above.',
    promoGsapBannerCardTitle: 'Campaign hero preview',
    promoGsapBannerCardDescription:
      'Aurora background, shimmering headline and an offer card lit where the pointer is.',
    promoSpotlightOfferTitle: 'VIP Early Access · Up to 25% Off',
    promoSpotlightOfferSubtitle: 'Hover to see the spotlight · click to pulse'
  },
  zh: {
    promoControlsCardTitle: '促销活动设计',
    promoControlsCardDescription: '设置活动横幅的标题、动效速度与动效预设，并预估受众提升。',
    promoHeadlineInputPlaceholder: '活动标题…',
    promoSpeedSliderCaption: '动效速度',
    promoSpeedSliderLabel: '动效速度',
    promoReducedSwitchLabel: '减少动效',
    btnOpenStorefrontLabel: '打开店铺预览',
    btnPresetPopLabel: '预设：弹出',
    btnPresetSlideLabel: '预设：滑入',
    btnPresetFadeLabel: '预设：淡入',
    promoWaapiGraphicsCardTitle: '活动横幅与徽章',
    promoWaapiGraphicsCardDescription: '横幅动效速度跟随上方的动效速度设置。',
    promoGsapBannerCardTitle: '活动主视觉预览',
    promoGsapBannerCardDescription: '极光背景、闪光标题，以及跟随指针的聚光优惠卡片。',
    promoSpotlightOfferTitle: '会员抢先购 · 最高 75 折',
    promoSpotlightOfferSubtitle: '悬停查看聚光效果 · 点击触发脉冲'
  }
} as const

/** Message catalog unit registering the `promotions` i18n namespace. */
export default defineMessages({
  defaultLocale: 'en',
  catalogs: 'promotionsMessages'
})
