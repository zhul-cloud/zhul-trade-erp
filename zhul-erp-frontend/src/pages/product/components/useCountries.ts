import { useEffect, useMemo, useState } from 'react';
import { type Country, countryApi } from '../service';

// 清单是静态的，整个页面生命周期里只请求一次；取到后同步记在 loaded，
// 之后挂载的组件第一帧就有清单，国家列不会先显示英文名加地球图标、再跳成中文加国旗（UI-139 C7）
let cache: Promise<Country[]> | null = null;
let loaded: Country[] | null = null;
/** 上次取清单失败：组件不再等，按原文显示 */
let failed = false;
const loadCountries = () => {
  if (!cache) {
    failed = false;
    cache = countryApi
      .list()
      .then((rows) => {
        loaded = rows;
        return rows;
      })
      .catch((e) => {
        cache = null;
        failed = true;
        throw e;
      });
  }
  return cache;
};

/** 登录后预先取国家清单（app.tsx 的 getInitialState），首屏的国家列直接显示中文；失败不影响进入系统 */
export const preloadCountries = () =>
  loadCountries().then(
    () => undefined,
    () => undefined,
  );

/**
 * 国家/地区清单，以及把已保存的英文名显示成「中文名 English」、只显示中文名、换成 ISO 两位代码的方法。
 * ready：清单已取到或取失败（失败时按原文显示）；还没取到时 CountryText 显示占位，不先显示英文
 */
export function useCountries() {
  const [list, setList] = useState<Country[]>(() => loaded ?? []);
  const [ready, setReady] = useState(() => loaded !== null || failed);
  useEffect(() => {
    if (loaded && list === loaded) return undefined;
    let alive = true;
    loadCountries()
      .then((rows) => {
        if (!alive) return;
        setList(rows);
        setReady(true);
      })
      .catch(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [list]);

  const options = useMemo(
    () =>
      list.map((c) => ({
        value: c.nameEn,
        label: `${c.nameZh} ${c.nameEn}`,
      })),
    [list],
  );
  const labelOf = useMemo(() => {
    const map = new Map(list.map((c) => [c.nameEn, `${c.nameZh} ${c.nameEn}`]));
    return (nameEn?: string) => (nameEn ? (map.get(nameEn) ?? nameEn) : '');
  }, [list]);

  const zhOf = useMemo(() => {
    const map = new Map(list.map((c) => [c.nameEn, c.nameZh]));
    return (nameEn?: string) => (nameEn ? (map.get(nameEn) ?? nameEn) : '');
  }, [list]);

  const codeOf = useMemo(() => {
    const map = new Map(list.map((c) => [c.nameEn, c.code]));
    return (nameEn?: string) => (nameEn ? map.get(nameEn) : undefined);
  }, [list]);

  /** 按英文名、两位代码或中文名找国家（各处保存的写法不完全一致） */
  const find = useMemo(() => {
    const map = new Map<string, Country>();
    for (const c of list) {
      map.set(c.nameEn.toLowerCase(), c);
      map.set(c.code.toLowerCase(), c);
      map.set(c.nameZh, c);
    }
    return (v?: string) => (v ? map.get(v.trim().toLowerCase()) : undefined);
  }, [list]);

  return { options, labelOf, zhOf, codeOf, find, ready };
}
