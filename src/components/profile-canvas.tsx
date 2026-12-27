"use client";

import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, ExternalLink, Music, Play } from "lucide-react";
import { AvatarImage } from "@/components/avatar-image";
import { PlatformIcon, platformLabel } from "@/components/social-icons";
import { resolveEmbed } from "@/lib/embeds";
import {
  avatarRadius,
  buttonStyle,
  cardStyle,
  fontStack,
  isPaperTheme,
  mediaRadius,
  mix,
  readableOn,
  shadowValue,
  shapeRadius,
  textureStyle,
  type Theme,
} from "@/lib/themes";
import {
  isWidgetType,
  parseWidgetConfig,
  type WidgetConfigMap,
  type WidgetType,
} from "@/lib/widgets";
import { cn, initials } from "@/lib/utils";

export type CanvasProfile = {
  displayName: string;
  username: string;
  bio?: string | null;
  avatarUrl?: string | null;
};

export type CanvasLink = {
  id?: string;
  title: string;
  description?: string | null;
  iconUrl?: string | null;
};

export type CanvasSocial = {
  id?: string;
  platform: string;
  url?: string | null;
};

export type CanvasWidget = {
  id: string;
  type: string;
  isVisible?: boolean;
  config: unknown;
};

type ProfileCanvasProps = {
  profile: CanvasProfile;
  links: CanvasLink[];
  socials: CanvasSocial[];
  widgets: CanvasWidget[];
  theme: Theme;
  showBranding?: boolean;
  interactive?: boolean;
  compact?: boolean;
  fullBleed?: boolean;
  safeArea?: boolean;
  className?: string;
};

export function ProfileCanvas({
  profile,
  links,
  socials,
  widgets,
  theme,
  showBranding = true,
  interactive = true,
  compact = false,
  fullBleed = false,
  safeArea = false,
  className,
}: ProfileCanvasProps) {
  const visible = widgets.filter((widget) => widget.isVisible !== false);
  const card = theme.layout === "card" && !fullBleed;
  const rootStyle = {
    background: theme.background,
    color: theme.textColor,
    fontFamily: fontStack(theme.font),
    "--paper-accent": theme.accentColor,
  } as CSSProperties;

  return (
    <div
      className={cn("relative overflow-hidden", className)}
      style={rootStyle}
    >
      {theme.backgroundImageUrl ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${theme.backgroundImageUrl})`, opacity: 0.55 }}
        />
      ) : null}

      {theme.texture !== "none" ? (
        <div aria-hidden className="pointer-events-none absolute inset-0" style={textureStyle(theme)} />
      ) : null}

      <div
        className={cn(
          "relative z-10 flex min-h-full flex-col items-center justify-center",
          compact ? "px-3 py-6" : "px-5 py-12 sm:px-6 sm:py-16",
          safeArea && (compact ? "pt-10 pb-6" : "pt-14 pb-10"),
        )}
      >
        <div
          className={cn(
            "w-full",
            card
              ? cn(
                  "relative max-w-[440px]",
                  compact ? "rounded-[22px] px-3 py-5" : "rounded-[30px] px-6 py-8 sm:px-7",
                )
              : fullBleed
                ? "max-w-none"
                : "max-w-[440px]",
          )}
          style={card ? cardStyle(theme) : undefined}
        >
          {card && isPaperTheme(theme) ? (
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute border",
                compact ? "inset-2 rounded-[14px]" : "inset-2.5 rounded-[20px]",
              )}
              style={{ borderColor: mix(theme.textColor, 9) }}
            />
          ) : null}
          <div className={cn("flex flex-col", compact ? "gap-4" : "gap-6")}>
            {visible.map((widget) => (
              <WidgetRenderer
                key={widget.id}
                widget={widget}
                profile={profile}
                links={links}
                socials={socials}
                theme={theme}
                interactive={interactive}
                compact={compact}
              />
            ))}
          </div>

          {showBranding ? (
            <div className={cn("flex justify-center", compact ? "mt-5" : "mt-7")}>
              {interactive ? (
                <Link
                  href="/"
                  className="text-[10px] font-medium uppercase tracking-[0.18em] transition-opacity hover:opacity-80"
                  style={{ color: theme.mutedColor }}
                >
                  Made with LinkNest
                </Link>
              ) : (
                <span
                  className="text-[10px] font-medium uppercase tracking-[0.18em]"
                  style={{ color: theme.mutedColor }}
                >
                  Made with LinkNest
                </span>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function WidgetRenderer({
  widget,
  profile,
  links,
  socials,
  theme,
  interactive,
  compact,
}: {
  widget: CanvasWidget;
  profile: CanvasProfile;
  links: CanvasLink[];
  socials: CanvasSocial[];
  theme: Theme;
  interactive: boolean;
  compact: boolean;
}) {
  if (!isWidgetType(widget.type)) return null;

  switch (widget.type as WidgetType) {
    case "header":
      return (
        <HeaderWidget
          config={parseWidgetConfig("header", widget.config)}
          profile={profile}
          theme={theme}
          compact={compact}
        />
      );
    case "links":
      return (
        <LinksWidget
          config={parseWidgetConfig("links", widget.config)}
          links={links}
          theme={theme}
          interactive={interactive}
          compact={compact}
        />
      );
    case "socials":
      return (
        <SocialsWidget
          config={parseWidgetConfig("socials", widget.config)}
          socials={socials}
          theme={theme}
          interactive={interactive}
          compact={compact}
        />
      );
    case "text":
      return <TextWidget config={parseWidgetConfig("text", widget.config)} theme={theme} />;
    case "image":
      return (
        <ImageWidget
          config={parseWidgetConfig("image", widget.config)}
          theme={theme}
          interactive={interactive}
        />
      );
    case "video":
      return (
        <VideoWidget
          config={parseWidgetConfig("video", widget.config)}
          theme={theme}
          interactive={interactive}
        />
      );
    case "music":
      return (
        <MusicWidget
          config={parseWidgetConfig("music", widget.config)}
          theme={theme}
          interactive={interactive}
        />
      );
    case "button":
      return (
        <ButtonWidget
          config={parseWidgetConfig("button", widget.config)}
          theme={theme}
          interactive={interactive}
        />
      );
    case "divider":
      return <DividerWidget config={parseWidgetConfig("divider", widget.config)} theme={theme} />;
    default:
      return null;
  }
}

function HeaderWidget({
  config,
  profile,
  theme,
  compact,
}: {
  config: WidgetConfigMap["header"];
  profile: CanvasProfile;
  theme: Theme;
  compact: boolean;
}) {
  const centered = config.align === "center";
  const paper = isPaperTheme(theme);
  const paperRing = compact ? 3 : 4;

  return (
    <div className={cn("flex flex-col", centered ? "items-center text-center" : "items-start text-left")}>
      {config.showAvatar ? (
        <div className="relative shrink-0">
          <div
            className={cn(
              "flex items-center justify-center overflow-hidden font-semibold",
              compact ? "size-16 text-xl" : "size-[88px] text-2xl",
            )}
            style={{
              borderRadius: avatarRadius(theme.avatarShape),
              background: paper
                ? "linear-gradient(145deg, #fffdfa 0%, #f1e9dc 100%)"
                : mix(theme.textColor, 12),
              border: `1px solid ${mix(theme.textColor, paper ? 14 : 16)}`,
              boxShadow: paper
                ? `0 0 0 ${paperRing}px rgba(255,255,255,0.72), 0 0 0 ${paperRing + 1}px ${mix(theme.textColor, 12)}, 0 20px 32px -24px rgba(47,33,20,0.5)`
                : theme.shadow === "soft"
                  ? "0 16px 32px -22px rgba(0,0,0,0.6)"
                  : "none",
            }}
          >
            {profile.avatarUrl ? (
              <AvatarImage
                src={profile.avatarUrl}
                alt={profile.displayName}
                className="size-full object-cover"
              />
            ) : (
              initials(profile.displayName || profile.username || "LN")
            )}
          </div>
          {paper ? (
            <span
              aria-hidden
              className={cn(
                "absolute flex items-center justify-center rounded-full border bg-[#fffefb]",
                compact ? "-bottom-1 -right-1 size-4" : "-bottom-1.5 -right-1.5 size-5",
              )}
              style={{
                borderColor: mix(theme.textColor, 14),
                boxShadow: "0 6px 12px -8px rgba(47,33,20,0.55)",
              }}
            >
              <span
                className={cn("rotate-45", compact ? "size-1.5" : "size-2")}
                style={{ background: theme.accentColor }}
              />
            </span>
          ) : null}
        </div>
      ) : null}

      <h1
        className={cn(
          "font-semibold leading-tight",
          paper ? "tracking-[-0.03em]" : "tracking-[-0.02em]",
          compact
            ? "mt-3 text-xl"
            : paper
              ? "mt-4 text-[1.65rem]"
              : "mt-4 text-[1.45rem]",
        )}
      >
        {profile.displayName}
      </h1>

      {config.showUsername ? (
        <p
          className={
            paper
              ? "mt-2 text-[10px] font-medium uppercase tracking-[0.2em]"
              : "mt-0.5 text-[13px]"
          }
          style={{ color: theme.mutedColor }}
        >
          @{profile.username}
        </p>
      ) : null}

      {config.showBio && profile.bio ? (
        <p
          className={cn(
            "leading-relaxed",
            paper ? "max-w-[320px] leading-[1.75]" : "max-w-[340px]",
            compact ? "mt-2 text-xs" : "mt-3 text-sm",
          )}
          style={{ color: theme.mutedColor }}
        >
          {profile.bio}
        </p>
      ) : null}

      {paper ? (
        <span
          aria-hidden
          className={cn("flex items-center", compact ? "mt-2.5 gap-1.5" : "mt-4 gap-2")}
        >
          <span
            className={cn("h-px", compact ? "w-5" : "w-7")}
            style={{ background: mix(theme.textColor, 18) }}
          />
          <span
            className={cn("rotate-45", compact ? "size-1" : "size-1.5")}
            style={{ background: theme.accentColor }}
          />
          <span
            className={cn("h-px", compact ? "w-5" : "w-7")}
            style={{ background: mix(theme.textColor, 18) }}
          />
        </span>
      ) : null}
    </div>
  );
}

function LinksWidget({
  config,
  links,
  theme,
  interactive,
  compact,
}: {
  config: WidgetConfigMap["links"];
  links: CanvasLink[];
  theme: Theme;
  interactive: boolean;
  compact: boolean;
}) {
  const paper = isPaperTheme(theme);

  if (links.length === 0) {
    return (
      <div
        className="border border-dashed px-4 py-5 text-center text-sm"
        style={{
          borderRadius: shapeRadius(theme.buttonShape),
          borderColor: mix(theme.textColor, 22),
          color: theme.mutedColor,
        }}
      >
        Links will appear here once you add them.
      </div>
    );
  }

  return (
    <div
      className={cn(
        config.layout === "grid"
          ? "grid grid-cols-2 gap-2"
          : cn("flex flex-col", compact ? "gap-2" : "gap-2.5"),
      )}
    >
      {links.map((link, index) => {
        const content = (
          <>
            {config.showIcons ? (
              link.iconUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={link.iconUrl}
                  alt=""
                  className="size-6 shrink-0 rounded-md object-cover"
                />
              ) : (
                <span
                  className={cn(
                    "size-1.5 shrink-0",
                    paper ? "rotate-45 rounded-[1px]" : "rounded-full",
                  )}
                  style={{ background: theme.accentColor }}
                />
              )
            ) : null}

            <span className="min-w-0 flex-1">
              <span
                className={cn(
                  "block truncate font-semibold leading-snug",
                  paper ? "text-[15px]" : "text-sm",
                )}
              >
                {link.title}
              </span>
              {config.showDescriptions && link.description ? (
                <span
                  className={cn(
                    "mt-0.5 block truncate text-[11px]",
                    paper ? "italic opacity-75" : "opacity-70",
                  )}
                >
                  {link.description}
                </span>
              ) : null}
            </span>

            <ExternalLink className="size-3.5 shrink-0 opacity-45" />
          </>
        );

        const classes = cn(
          "group flex w-full items-center text-left",
          compact ? "gap-2.5" : "gap-3",
          config.layout === "grid" ? "px-3 py-3" : compact ? "px-3 py-2.5" : "px-4 py-3.5",
          paper && "paper-link",
          interactive && "hover:-translate-y-0.5 hover:brightness-[1.03] active:translate-y-0",
        );

        const style = buttonStyle(theme);

        return interactive && link.id ? (
          <a
            key={link.id ?? index}
            href={`/l/${link.id}`}
            target="_blank"
            rel="noreferrer"
            className={classes}
            style={style}
          >
            {content}
          </a>
        ) : (
          <div key={link.id ?? index} className={classes} style={style}>
            {content}
          </div>
        );
      })}
    </div>
  );
}

function SocialsWidget({
  config,
  socials,
  theme,
  interactive,
  compact,
}: {
  config: WidgetConfigMap["socials"];
  socials: CanvasSocial[];
  theme: Theme;
  interactive: boolean;
  compact: boolean;
}) {
  if (socials.length === 0) return null;

  const alignment = config.align === "center" ? "justify-center" : "justify-start";
  const paper = isPaperTheme(theme);

  return (
    <div className={cn("flex flex-wrap items-center", compact ? "gap-1.5" : "gap-2", alignment)}>
      {socials.map((social, index) => {
        const label = platformLabel(social.platform);
        const content =
          config.style === "pills" ? (
            <>
              <PlatformIcon platform={social.platform} className={compact ? "size-3.5" : "size-4"} />
              <span className={cn("font-medium", compact ? "text-[11px]" : "text-xs")}>{label}</span>
            </>
          ) : (
            <PlatformIcon platform={social.platform} className={compact ? "size-3.5" : "size-4"} />
          );

        const className = cn(
          "inline-flex items-center justify-center transition",
          config.style === "pills"
            ? compact
              ? "h-8 gap-1.5 px-3"
              : "h-9 gap-2 px-3.5"
            : compact
              ? "size-8"
              : "size-10",
          paper && "paper-chip",
          interactive && "hover:-translate-y-0.5 hover:opacity-90",
        );

        const style = {
          borderRadius: "999px",
          background: paper
            ? "linear-gradient(180deg, rgba(255,255,255,0.92), rgba(250,245,237,0.82))"
            : mix(theme.textColor, 10),
          border: `1px solid ${mix(theme.textColor, paper ? 14 : 18)}`,
          color: theme.textColor,
          boxShadow: paper
            ? "0 1px 0 rgba(255,255,255,0.9) inset, 0 8px 14px -12px rgba(47,33,20,0.45)"
            : undefined,
        };

        const key = social.id ?? `${social.platform}-${index}`;

        return interactive && social.url ? (
          <a
            key={key}
            href={social.url}
            target="_blank"
            rel="noreferrer"
            aria-label={label}
            className={className}
            style={style}
          >
            {content}
          </a>
        ) : (
          <span key={key} className={className} style={style} aria-label={label}>
            {content}
          </span>
        );
      })}
    </div>
  );
}

function TextWidget({
  config,
  theme,
}: {
  config: WidgetConfigMap["text"];
  theme: Theme;
}) {
  if (!config.heading && !config.body) return null;
  const paper = isPaperTheme(theme);

  return (
    <div
      className={cn("w-full", config.align === "center" ? "mx-auto max-w-[360px] text-center" : "text-left")}
    >
      {config.heading ? (
        <div
          className={cn(
            paper && "flex flex-col",
            config.align === "center" ? "items-center" : "items-start",
          )}
        >
          <h2
            className={cn(
              "text-base font-semibold",
              paper && "text-[1.05rem] tracking-[-0.01em]",
            )}
          >
            {config.heading}
          </h2>
          {paper ? (
            <span
              aria-hidden
              className="mt-2 block h-px w-7"
              style={{ background: mix(theme.accentColor, 65) }}
            />
          ) : null}
        </div>
      ) : null}
      {config.body ? (
        <p
          className={cn(
            "mt-1.5 whitespace-pre-line leading-relaxed",
            paper ? "text-[13px] leading-[1.75]" : "text-sm",
          )}
          style={{ color: theme.mutedColor }}
        >
          {config.body}
        </p>
      ) : null}
    </div>
  );
}

function ImageWidget({
  config,
  theme,
  interactive,
}: {
  config: WidgetConfigMap["image"];
  theme: Theme;
  interactive: boolean;
}) {
  const radius = mediaRadius(theme.buttonShape);
  const paper = isPaperTheme(theme);

  if (!config.url) {
    return (
      <div
        className="flex aspect-[4/3] items-center justify-center border border-dashed text-xs"
        style={{
          borderRadius: radius,
          borderColor: mix(theme.textColor, 22),
          color: theme.mutedColor,
        }}
      >
        Add an image URL to show it here
      </div>
    );
  }

  const image = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={config.url}
      alt={config.alt}
      className="block max-h-[340px] w-full object-cover"
      style={{ borderRadius: radius }}
    />
  );
  const framedImage = paper ? (
    <div
      style={{
        padding: 6,
        background: "#fffefb",
        borderRadius: radius,
        border: `1px solid ${mix(theme.textColor, 14)}`,
        boxShadow:
          "0 1px 0 rgba(255, 255, 255, 0.9) inset, 0 18px 30px -24px rgba(47, 33, 20, 0.5), 0 4px 10px -8px rgba(47, 33, 20, 0.18)",
      }}
    >
      {image}
    </div>
  ) : (
    image
  );

  return (
    <figure>
      {config.href && interactive ? (
        <a href={config.href} target="_blank" rel="noreferrer" className="block">
          {framedImage}
        </a>
      ) : (
        framedImage
      )}
      {config.caption ? (
        <figcaption
          className={cn("mt-2 text-center text-xs", paper && "italic")}
          style={{ color: theme.mutedColor }}
        >
          {config.caption}
        </figcaption>
      ) : null}
    </figure>
  );
}

function VideoWidget({
  config,
  theme,
  interactive,
}: {
  config: WidgetConfigMap["video"];
  theme: Theme;
  interactive: boolean;
}) {
  const embed = resolveEmbed(config.url);
  const radius = mediaRadius(theme.buttonShape);
  const paper = isPaperTheme(theme);
  const paperMediaShadow = paper
    ? "0 1px 0 rgba(255,255,255,0.9) inset, 0 18px 30px -24px rgba(47,33,20,0.5)"
    : undefined;

  if (embed) {
    return (
      <figure>
        <div
          className="overflow-hidden"
          style={{
            borderRadius: radius,
            border: `1px solid ${mix(theme.textColor, 16)}`,
            boxShadow: paperMediaShadow,
          }}
        >
          <div className="aspect-video w-full">
            <iframe
              src={embed.src}
              title={config.title || "Embedded video"}
              className="size-full"
              loading="lazy"
              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        </div>
        {config.caption ? (
          <figcaption className="mt-2 text-center text-xs" style={{ color: theme.mutedColor }}>
            {config.caption}
          </figcaption>
        ) : null}
      </figure>
    );
  }

  if (!config.url) {
    return (
      <div
        className="flex aspect-video items-center justify-center gap-2 border border-dashed text-xs"
        style={{
          borderRadius: radius,
          borderColor: mix(theme.textColor, 22),
          color: theme.mutedColor,
        }}
      >
        <Play className="size-3.5" />
        Paste a YouTube or Vimeo link
      </div>
    );
  }

  return (
    <SmartLinkCard
      href={config.url}
      title={config.title || "Watch the video"}
      caption={config.caption}
      icon={<Play className="size-4" />}
      theme={theme}
      interactive={interactive}
    />
  );
}

function MusicWidget({
  config,
  theme,
  interactive,
}: {
  config: WidgetConfigMap["music"];
  theme: Theme;
  interactive: boolean;
}) {
  const embed = resolveEmbed(config.url);
  const radius = mediaRadius(theme.buttonShape);
  const paper = isPaperTheme(theme);

  if (embed && embed.kind === "spotify") {
    return (
      <div
        className="overflow-hidden"
        style={{
          borderRadius: radius,
          border: `1px solid ${mix(theme.textColor, 16)}`,
          boxShadow: paper
            ? "0 1px 0 rgba(255,255,255,0.9) inset, 0 18px 30px -24px rgba(47,33,20,0.5)"
            : undefined,
        }}
      >
        <iframe
          src={embed.src}
          title={config.title || "Embedded track"}
          width="100%"
          height={embed.height ?? 152}
          loading="lazy"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }

  if (!config.url) {
    return (
      <div
        className="flex h-16 items-center justify-center gap-2 border border-dashed text-xs"
        style={{
          borderRadius: radius,
          borderColor: mix(theme.textColor, 22),
          color: theme.mutedColor,
        }}
      >
        <Music className="size-3.5" />
        Paste a Spotify link
      </div>
    );
  }

  return (
    <SmartLinkCard
      href={config.url}
      title={config.title || "Listen"}
      icon={<Music className="size-4" />}
      theme={theme}
      interactive={interactive}
    />
  );
}

function ButtonWidget({
  config,
  theme,
  interactive,
}: {
  config: WidgetConfigMap["button"];
  theme: Theme;
  interactive: boolean;
}) {
  const label = config.label || "Learn more";
  const paper = isPaperTheme(theme);
  const className = cn(
    "flex w-full items-center justify-center gap-2 px-4 py-3.5 text-sm font-semibold transition",
    paper && "paper-cta",
  );
  const style = {
    borderRadius: shapeRadius(theme.buttonShape),
    background: theme.accentColor,
    color: readableOn(theme.accentColor, theme.buttonTextColor),
    border: "1px solid transparent",
    boxShadow: paper
      ? "0 1px 0 rgba(255,255,255,0.28) inset, 0 16px 26px -18px rgba(86,31,20,0.65)"
      : shadowValue(theme),
  };

  const content = (
    <>
      {label}
      <ArrowUpRight className="size-4" />
    </>
  );

  if (interactive && config.url) {
    return (
      <a href={config.url} target="_blank" rel="noreferrer" className={className} style={style}>
        {content}
      </a>
    );
  }

  return (
    <div className={className} style={style}>
      {content}
    </div>
  );
}

function DividerWidget({
  config,
  theme,
}: {
  config: WidgetConfigMap["divider"];
  theme: Theme;
}) {
  if (config.style === "space") return <div className="h-2" />;

  if (config.style === "dots") {
    return (
      <div className="flex items-center justify-center gap-1.5">
        {[0, 1, 2].map((dot) => (
          <span
            key={dot}
            className="size-1 rounded-full"
            style={{ background: mix(theme.textColor, 35) }}
          />
        ))}
      </div>
    );
  }

  if (config.style === "line" && isPaperTheme(theme)) {
    return (
      <div className="flex w-full items-center gap-2" aria-hidden>
        <span className="h-px flex-1" style={{ background: mix(theme.textColor, 16) }} />
        <span className="size-1 rotate-45" style={{ background: theme.accentColor }} />
        <span className="h-px flex-1" style={{ background: mix(theme.textColor, 16) }} />
      </div>
    );
  }

  return <div className="h-px w-full" style={{ background: mix(theme.textColor, 18) }} />;
}

function SmartLinkCard({
  href,
  title,
  caption,
  icon,
  theme,
  interactive,
}: {
  href: string;
  title: string;
  caption?: string;
  icon: ReactNode;
  theme: Theme;
  interactive: boolean;
}) {
  const paper = isPaperTheme(theme);
  const className = cn(
    "flex w-full items-center gap-3 px-4 py-3.5 text-left",
    paper && "paper-link",
  );
  const style = {
    ...buttonStyle(theme),
    borderRadius: mediaRadius(theme.buttonShape),
  };
  const content = (
    <>
      <span className="shrink-0 opacity-80">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{title}</span>
        {caption ? <span className="mt-0.5 block truncate text-[11px] opacity-70">{caption}</span> : null}
      </span>
      <ArrowUpRight className="size-4 shrink-0 opacity-60" />
    </>
  );

  return interactive ? (
    <a href={href} target="_blank" rel="noreferrer" className={className} style={style}>
      {content}
    </a>
  ) : (
    <div className={className} style={style}>
      {content}
    </div>
  );
}
