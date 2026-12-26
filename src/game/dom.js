// dom.js — DOM 헬퍼. ui/input/map 등이 공통으로 쓰며 순환 참조를 피하기 위해 분리했다.
export const $ = (id) => document.getElementById(id);
