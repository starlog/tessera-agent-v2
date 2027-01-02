// 비서의 도구 목록. 새 도구는 파일을 만들고 여기에 두 줄을 더한다. 이 차례대로 AI에게 보인다
import help from './help.ts'
import look from './look.ts'
import walk_to from './walk_to.ts'
import act from './act.ts'
import use from './use.ts'
import say from './say.ts'
import leave from './leave.ts'
import items from './items.ts'
import items_delete from './items_delete.ts'
import items_restore from './items_restore.ts'
import items_folder from './items_folder.ts'
import wear from './wear.ts'
import hud from './hud.ts'
import image_draw from './image_draw.ts'
import texture_save from './texture_save.ts'
import model_make from './model_make.ts'
import object_make from './object_make.ts'
import object_download from './object_download.ts'
import object_read from './object_read.ts'
import object_edit from './object_edit.ts'
import script_test from './script_test.ts'
import motion_make from './motion_make.ts'
import perform from './perform.ts'
import body_read from './body_read.ts'
import garment_make from './garment_make.ts'
import avatar_make from './avatar_make.ts'
import clothes_make from './clothes_make.ts'
import note_make from './note_make.ts'
import place from './place.ts'
import placed from './placed.ts'
import scene_view from './scene_view.ts'
import screenshot from './screenshot.ts'
import photo_read from './photo_read.ts'
import photo_show from './photo_show.ts'
import photo_save from './photo_save.ts'
import move from './move.ts'
import renew from './renew.ts'
import take_back from './take_back.ts'
import script_log from './script_log.ts'
import room_plan from './room_plan.ts'
import room_furnish from './room_furnish.ts'
import land_decorate from './land_decorate.ts'
import land_read from './land_read.ts'
import land_shape from './land_shape.ts'
import land_assets from './land_assets.ts'
import land_return from './land_return.ts'
import farm_do from './farm_do.ts'
import land_music from './land_music.ts'
import remind from './remind.ts'
import remember from './remember.ts'
import forget from './forget.ts'
import world_news from './world_news.ts'
import discover from './discover.ts'
import market from './market.ts'
import perms_set from './perms_set.ts'
import play from './play.ts'
import file_list from './file_list.ts'
import file_read from './file_read.ts'
import file_upload from './file_upload.ts'
import file_write from './file_write.ts'
import file_edit from './file_edit.ts'
import file_delete from './file_delete.ts'
import file_run from './file_run.ts'
import hand_over from './hand_over.ts'
import pet_motion from './pet_motion.ts'
import pet_order from './pet_order.ts'
import seat_read from './seat_read.ts'
import seat_try from './seat_try.ts'
import seat_save from './seat_save.ts'
import seat_pick from './seat_pick.ts'
import type { Tool } from './tool.ts'

export const tools: Tool[] = [
  help, look, walk_to, act, use, say, leave, items,
  items_delete, items_restore, items_folder, perms_set, market, wear, image_draw, texture_save, model_make, object_make, object_read, object_download,
  object_edit, script_test, motion_make, perform, pet_motion, body_read, garment_make, avatar_make, clothes_make,
  note_make, place, placed, hud, scene_view, screenshot, photo_read, photo_show, photo_save, move, renew, take_back,
  script_log, seat_read, seat_try, seat_save, room_plan, room_furnish, land_decorate, land_read, land_shape, land_assets, land_return, farm_do, land_music,
  remind, remember, forget, world_news, discover, play, file_list, file_read, file_upload, file_write, file_edit,
  file_delete, file_run, hand_over, pet_order, seat_pick,
]

/** 일하는 동안 보일 말 */
export function speak(tool: Tool, input: unknown): string {
  const name = tool.named && (input as { name?: unknown } | null)?.name
  const what = typeof name === 'string' ? name.trim().slice(0, 30) : ''
  return what ? `‘${what}’ ${tool.doing}` : tool.doing
}
