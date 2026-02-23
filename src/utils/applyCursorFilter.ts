export function applyCursorFilter(
    //@ts-ignore
    items,cursorScore,cursorPostId
){
    if (cursorScore===null || cursorPostId===null){
        return items;
    }
    //@ts-ignore
    return items.filter(item=>{
        if(item.score<cursorScore){
            return true;
        }
        if (item.score === cursorScore && item.post.id < cursorPostId) {
        return true;
        }
        return false;
    });
}