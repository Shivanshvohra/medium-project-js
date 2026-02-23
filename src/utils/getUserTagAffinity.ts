//@ts-ignore
export async function getUserTagAffinity(prisma,userId){
    const views = await prisma.postView.findMany({
        where:{ userId },
        select:{
            post:{
                select:{
                    tags:{
                        select:{
                            tag:{select:{ name: true } }
                        }
                    }
                }
            }
        }
    });

    const tagCount= new Map<String,number>();

    for(const view of views){
        for(const pt of view.post.tags){
            const tag=pt.tag.name;
            tagCount.set(tag,(tagCount.get(tag) || 0) + 1);
        }
    }
    return tagCount;
}